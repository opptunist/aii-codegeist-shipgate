/**
 * Deterministic Fail-Closed Release Gate, Fact-Consistency Verifier & Ledger (`Aii ShipGate`).
 * Runs 100% serverless on Atlassian Forge nodejs24.x (Runs on Atlassian eligible).
 */

import { createHash } from "node:crypto";

const DONE_STATUS_CAT = new Set(["done", "closed", "resolved", "complete", "completed"]);
const PLACEHOLDER_RE = /\b(tbd|todo|placeholder|fixme|fill later|lorem ipsum)\b/i;

/**
 * Recursively extract plain text from Atlassian Document Format (ADF) or strings.
 * @param {unknown} node
 * @returns {string}
 */
export function extractAdfText(node) {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(extractAdfText).filter(Boolean).join(" ");
  if (typeof node === "object") {
    const parts = [];
    if (typeof node.text === "string") parts.push(node.text);
    if (Array.isArray(node.content)) parts.push(extractAdfText(node.content));
    return parts.filter(Boolean).join(node.type === "paragraph" || node.type === "listItem" ? "\n" : " ");
  }
  return "";
}

/**
 * Extract Confluence page IDs referenced in text or remote links.
 * @param {string} text
 * @param {Array<Record<string, any>>} remoteLinks
 * @returns {string[]}
 */
export function extractConfluencePageIds(text, remoteLinks = []) {
  const ids = new Set();
  const sources = [text || ""];
  for (const rl of remoteLinks) {
    if (rl?.object?.url) sources.push(String(rl.object.url));
    if (rl?.globalId) sources.push(String(rl.globalId));
  }
  const patterns = [/\/pages\/(\d{5,})/g, /[?&]pageId=(\d{5,})/g];
  for (const src of sources) {
    for (const re of patterns) {
      let m;
      while ((m = re.exec(src)) !== null) {
        ids.add(m[1]);
      }
    }
  }
  return [...ids];
}

function isDoneStatus(statusObj) {
  const cat = String(statusObj?.statusCategory?.key || statusObj?.statusCategory?.name || "").toLowerCase();
  const name = String(statusObj?.name || "").toLowerCase();
  return DONE_STATUS_CAT.has(cat) || DONE_STATUS_CAT.has(name);
}

/**
 * Extract unit-scoped quantitative metrics (e.g., "50ms", "99.9%", "18.1gb", "v2.1") for spec parity checks.
 * Prevents silent SLA/version contradictions between Jira tickets and linked Confluence specs.
 * @param {string} text
 * @returns {Array<{raw: string, num: string, unit: string, ctx: string}>}
 */
export function extractUnitMetrics(text) {
  const out = [];
  const re = /\b(\d+(?:\.\d+)?)\s*(ms|s|sec|%|gb|mb|tb|kb|rps|qps|hrs?|days?)\b/gi;
  const clean = String(text || "");
  let m;
  while ((m = re.exec(clean)) !== null) {
    const start = Math.max(0, m.index - 24);
    const end = Math.min(clean.length, m.index + m[0].length + 24);
    const windowWords = clean.slice(start, end).toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3);
    out.push({
      raw: m[0].toLowerCase(),
      num: m[1],
      unit: m[2].toLowerCase().replace(/s$/, ""),
      ctx: windowWords.join(" "),
    });
  }
  return out;
}

/**
 * Compare unit-scoped SLA/numeric statements between Jira issue text and linked Confluence pages.
 * @param {string} issueText
 * @param {Array<Record<string, any>>} confluencePages
 */
export function detectSpecContradictions(issueText, confluencePages = []) {
  if (!confluencePages.length) return [];
  const ticketMetrics = extractUnitMetrics(issueText);
  if (!ticketMetrics.length) return [];
  const contradictions = [];
  const stopWords = new Set(["the", "and", "for", "with", "must", "shall", "under", "max", "min", "less", "than"]);

  for (const page of confluencePages) {
    const pageMetrics = extractUnitMetrics(`${page.title || ""} ${page.excerpt || ""}`);
    for (const tm of ticketMetrics) {
      const tToks = new Set(tm.ctx.split(" ").filter((w) => !stopWords.has(w) && w !== tm.num && w !== tm.unit));
      for (const pm of pageMetrics) {
        if (tm.unit !== pm.unit || tm.num === pm.num) continue;
        const pToks = pm.ctx.split(" ").filter((w) => !stopWords.has(w) && w !== pm.num && w !== pm.unit);
        const shared = pToks.filter((w) => tToks.has(w) && !/^\d+$/.test(w));
        if (shared.length >= 1) {
          contradictions.push({
            pageTitle: page.title || `Page ${page.id}`,
            ticketClaim: tm.raw,
            specClaim: pm.raw,
            sharedTopic: shared[0],
          });
        }
      }
    }
  }
  return contradictions;
}

/**
 * Compute SHA-256 tamper-evident release certificate hash.
 */
export function computeCertificateHash(payload, prevHash = "GENESIS") {
  const canonical = JSON.stringify({
    issueKey: payload.issueKey,
    gateValue: payload.gateValue,
    readinessScore: payload.readinessScore,
    passedCount: payload.passedCount,
    totalChecks: payload.totalChecks,
    waiverActive: Boolean(payload.waiverActive),
    prevHash: prevHash || "GENESIS",
  });
  return createHash("sha256").update(canonical).digest("hex").slice(0, 16);
}

/**
 * Evaluate fail-closed G=1 release readiness across 6 auditable gates (C1..C6).
 * @param {Record<string, any>} issue - Jira REST v3 issue payload
 * @param {Array<Record<string, any>>} remoteLinks - Jira remote links payload
 * @param {Array<Record<string, any>>} confluencePages - Fetched Confluence page summaries
 * @param {Record<string, any>|null} waiver - Stored KVS manual override record if any
 * @param {string} prevChainHash - Previous ledger SHA-256 prefix
 */
export function evaluateIssueGate(issue, remoteLinks = [], confluencePages = [], waiver = null, prevChainHash = "GENESIS") {
  const fields = issue?.fields || {};
  const key = String(issue?.key || "UNKNOWN");
  const summary = String(fields.summary || "").trim();
  const descText = extractAdfText(fields.description).trim();
  const fullBlob = `${summary}\n${descText}`;
  const priority = String(fields.priority?.name || "Medium");
  const isHighRisk = /^(highest|high|critical|blocker|p0|p1)$/i.test(priority);

  const checks = [];

  // C1: Acceptance criteria / actionable spec present without placeholders
  const hasChecklist = /(\[[ x]\]|acceptance criteria|given\s+.*\s+when|test plan|requirements?)/i.test(descText);
  const hasPlaceholders = PLACEHOLDER_RE.test(descText);
  const c1Pass = descText.length >= 40 && (hasChecklist || descText.split(/\n+/).length >= 3) && !hasPlaceholders;
  checks.push({
    id: "C1",
    title: "Testable Acceptance Criteria & Zero Placeholders",
    status: c1Pass ? "PASS" : "FAIL",
    detail: hasPlaceholders
      ? "Description still contains TBD/TODO/placeholder markers."
      : descText.length < 40
        ? `Description too brief (${descText.length} chars) — add explicit acceptance criteria.`
        : c1Pass
          ? `Verified ${descText.length} chars with structured criteria.`
          : "Add explicit Acceptance Criteria or checklist items before shipping.",
  });

  // C2: Unresolved blockers & open subtasks
  const activeBlockers = [];
  for (const link of fields.issuelinks || []) {
    const inward = link.inwardIssue;
    const typeName = String(link.type?.inward || link.type?.name || "").toLowerCase();
    if (inward && /block|depend|require/.test(typeName) && !isDoneStatus(inward.fields?.status)) {
      activeBlockers.push(`${inward.key} (${inward.fields?.status?.name || "Open"})`);
    }
  }
  const openSubtasks = (fields.subtasks || [])
    .filter((st) => !isDoneStatus(st.fields?.status))
    .map((st) => `${st.key} (${st.fields?.status?.name || "Open"})`);
  const c2Pass = activeBlockers.length === 0 && openSubtasks.length === 0;
  checks.push({
    id: "C2",
    title: "Zero Unresolved Blockers or Subtasks",
    status: c2Pass ? "PASS" : "FAIL",
    detail: c2Pass
      ? "No open upstream blockers or incomplete subtasks."
      : [
          activeBlockers.length ? `Blocked by: ${activeBlockers.join(", ")}` : "",
          openSubtasks.length ? `Open subtasks: ${openSubtasks.join(", ")}` : "",
        ].filter(Boolean).join(" | "),
  });

  // C3: Code PR / verification test run / rollback note
  const prLinks = remoteLinks.filter((rl) => /(github\.com|bitbucket\.org|gitlab\.com|pull|merge_requests)/i.test(String(rl?.object?.url || "")));
  const hasTestOrRollback = !hasPlaceholders && /(verified|pytest|unittest|jest|vitest|npm test|node --test|rollback|canary|ci passed)/i.test(fullBlob);
  const c3Pass = prLinks.length > 0 || hasTestOrRollback;
  checks.push({
    id: "C3",
    title: "Verification Evidence or Linked Pull Request",
    status: c3Pass ? "PASS" : "FAIL",
    detail: c3Pass
      ? `${prLinks.length} PR link(s); test/rollback signal=${hasTestOrRollback ? "present" : "linked-PR"}.`
      : "No linked PR/commit URL or test/rollback verification evidence found.",
  });

  // C4: Linked Confluence spec cross-check (optional when not high risk, required when high priority or linked)
  const badConf = confluencePages.filter((p) => PLACEHOLDER_RE.test(`${p.title || ""} ${p.excerpt || ""}`));
  const c4Pass = badConf.length === 0 && (!isHighRisk || confluencePages.length > 0 || /spec|adr|rfc|confluence/i.test(fullBlob));
  checks.push({
    id: "C4",
    title: "Confluence Spec / Runbook Completeness",
    status: c4Pass ? "PASS" : "FAIL",
    detail: badConf.length > 0
      ? `Linked Confluence spec (${badConf.map((p) => p.title).join(", ")}) contains TBD/TODO placeholders.`
      : confluencePages.length > 0
        ? `Cross-checked ${confluencePages.length} linked Confluence page(s); no unresolved placeholders.`
        : isHighRisk
          ? `Priority is ${priority} — link a Confluence spec/ADR/runbook page before shipping.`
          : "No conflicting Confluence spec placeholders detected.",
  });

  // C5: Spec-to-Ticket Fact Parity (catches SLA/numeric contradictions across Jira & Confluence)
  const contradictions = detectSpecContradictions(fullBlob, confluencePages);
  const c5Pass = contradictions.length === 0;
  checks.push({
    id: "C5",
    title: "Spec-to-Ticket Quantitative Parity",
    status: c5Pass ? "PASS" : "FAIL",
    detail: c5Pass
      ? (confluencePages.length > 0
          ? "Unit/SLA numbers match linked Confluence specifications cleanly."
          : "No contradictory cross-page unit/SLA metrics detected.")
      : contradictions
          .slice(0, 2)
          .map((c) => `Mismatch on "${c.sharedTopic}": Jira="${c.ticketClaim}" vs "${c.pageTitle}"="${c.specClaim}"`)
          .join(" | "),
  });

  // C6: Owner & deployment accountability
  const hasAssignee = Boolean(fields.assignee?.accountId || fields.assignee?.displayName);
  const c6Pass = hasAssignee;
  checks.push({
    id: "C6",
    title: "Assigned Owner Accountability",
    status: c6Pass ? "PASS" : "FAIL",
    detail: hasAssignee
      ? `Owner: ${fields.assignee?.displayName || fields.assignee?.accountId}`
      : "Issue is unassigned — assign an accountable engineer before release.",
  });

  const failedChecks = checks.filter((c) => c.status === "FAIL");
  const passedCount = checks.length - failedChecks.length;
  const readinessScore = Math.round((passedCount / checks.length) * 100);
  const waiverActive = Boolean(waiver && waiver.approved && !waiver.revoked);
  const gatePassed = failedChecks.length === 0 || waiverActive;

  const baseResult = {
    issueKey: key,
    summary,
    statusName: String(fields.status?.name || "Unknown"),
    priority,
    gate: gatePassed ? "PASS" : "FAIL",
    gateValue: gatePassed ? 1 : 0,
    waiverActive,
    waiver,
    readinessScore,
    passedCount,
    totalChecks: checks.length,
    checks,
    repairActions: failedChecks.map((c, idx) => `${idx + 1}. [${c.id}] ${c.detail}`),
    evaluatedAt: new Date().toISOString(),
  };

  return {
    ...baseResult,
    certificateHash: computeCertificateHash(baseResult, prevChainHash),
    prevChainHash: prevChainHash || "GENESIS",
  };
}

/**
 * Aggregate project release readiness KPIs across evaluated issue reports.
 * @param {Array<Record<string, any>>} reports
 */
export function aggregateProjectMetrics(reports = []) {
  const total = reports.length;
  if (!total) {
    return { total: 0, readyCount: 0, blockedCount: 0, readyPct: 0, avgScore: 0, topBlocker: "None" };
  }
  let readyCount = 0;
  let scoreSum = 0;
  const failCounts = new Map();
  for (const r of reports) {
    if (r.gate === "PASS") readyCount += 1;
    scoreSum += Number(r.readinessScore || 0);
    for (const c of r.checks || []) {
      if (c.status === "FAIL") {
        failCounts.set(c.id, (failCounts.get(c.id) || 0) + 1);
      }
    }
  }
  let topBlocker = "None";
  let topN = 0;
  for (const [cid, n] of failCounts.entries()) {
    if (n > topN) {
      topN = n;
      topBlocker = `${cid} (${n})`;
    }
  }
  return {
    total,
    readyCount,
    blockedCount: total - readyCount,
    readyPct: Math.round((readyCount / total) * 100),
    avgScore: Math.round(scoreSum / total),
    topBlocker,
  };
}
