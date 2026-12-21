import { asApp, route } from "@forge/api";
import { kvs } from "@forge/kvs";
import * as ResolverPkg from "@forge/resolver";
import {
  aggregateProjectMetrics,
  evaluateIssueGate,
  extractAdfText,
  extractConfluencePageIds,
} from "./gateEngine.js";

const Resolver =
  typeof ResolverPkg.default === "function"
    ? ResolverPkg.default
    : typeof ResolverPkg.default?.default === "function"
      ? ResolverPkg.default.default
      : ResolverPkg;

const resolver = new Resolver();

function normalizeIssueKey(rawKey) {
  const clean = String(rawKey || "").trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{1,15}-\d+$/.test(clean)) {
    throw new Error(`Invalid Jira issue key: ${rawKey}`);
  }
  return clean;
}

function normalizeProjectKey(rawKey) {
  const clean = String(rawKey || "").trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{1,15}$/.test(clean)) {
    throw new Error(`Invalid Jira project key: ${rawKey}`);
  }
  return clean;
}

async function fetchRemoteLinks(issueKey) {
  try {
    const rlResp = await asApp().requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`);
    return rlResp.ok ? await rlResp.json() : [];
  } catch {
    return [];
  }
}

async function fetchConfluencePages(pageIds) {
  const pages = [];
  for (const id of pageIds.slice(0, 4)) {
    try {
      const resp = await asApp().requestConfluence(route`/wiki/api/v2/pages/${id}?body-format=storage`);
      if (!resp.ok) continue;
      const data = await resp.json();
      const rawBody = String(data?.body?.storage?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      pages.push({
        id: String(id),
        title: String(data?.title || `Page ${id}`),
        excerpt: rawBody.slice(0, 800),
      });
    } catch {
      // Optional Confluence cross-check gracefully degrades if Confluence is absent on site
    }
  }
  return pages;
}

async function appendProjectLedger(projectKey, report) {
  const ledgerKey = `cert-ledger:${projectKey}`;
  const headKey = `cert-head:${projectKey}`;
  const prev = (await kvs.get(ledgerKey)) || [];
  const entry = {
    issueKey: report.issueKey,
    gate: report.gate,
    gateValue: report.gateValue,
    readinessScore: report.readinessScore,
    certificateHash: report.certificateHash,
    prevChainHash: report.prevChainHash,
    waiverActive: report.waiverActive,
    evaluatedAt: report.evaluatedAt,
  };
  const updated = [entry, ...prev.filter((e) => e.issueKey !== report.issueKey || e.certificateHash !== report.certificateHash)].slice(0, 30);
  await kvs.set(ledgerKey, updated);
  await kvs.set(headKey, report.certificateHash);
  return updated;
}

async function evaluateFullIssuePayload(issue) {
  const safeKey = issue.key;
  const projKey = String(issue?.fields?.project?.key || safeKey.split("-")[0]);
  const remoteLinks = await fetchRemoteLinks(safeKey);
  const descText = extractAdfText(issue?.fields?.description);
  const pageIds = extractConfluencePageIds(descText, remoteLinks);
  const confluencePages = await fetchConfluencePages(pageIds);
  const waiver = (await kvs.get(`waiver:${safeKey}`)) || null;
  const prevHash = (await kvs.get(`cert-head:${projKey}`)) || "GENESIS";
  return evaluateIssueGate(issue, remoteLinks, confluencePages, waiver, prevHash);
}

async function runAuditForIssue(issueKey) {
  const safeKey = normalizeIssueKey(issueKey);
  const issueResp = await asApp()
    .requestJira(route`/rest/api/3/issue/${safeKey}?fields=summary,description,status,priority,assignee,issuelinks,subtasks,project`);
  if (!issueResp.ok) {
    throw new Error(`Jira API returned ${issueResp.status} for ${safeKey}`);
  }
  const issue = await issueResp.json();
  const report = await evaluateFullIssuePayload(issue);
  await kvs.set(`audit:${safeKey}`, report);

  const projKey = String(issue?.fields?.project?.key || safeKey.split("-")[0]);
  const indexKey = `project-audits:${projKey}`;
  const existing = (await kvs.get(indexKey)) || [];
  const merged = [
    {
      issueKey: report.issueKey,
      summary: report.summary,
      statusName: report.statusName,
      priority: report.priority,
      gate: report.gate,
      readinessScore: report.readinessScore,
      certificateHash: report.certificateHash,
      evaluatedAt: report.evaluatedAt,
    },
    ...existing.filter((x) => x.issueKey !== report.issueKey),
  ].slice(0, 40);
  await kvs.set(indexKey, merged);
  await appendProjectLedger(projKey, report);
  return report;
}

resolver.define("auditCurrentIssue", async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  if (!issueKey) throw new Error("No issueKey in context");
  return await runAuditForIssue(issueKey);
});

resolver.define("listProjectGates", async ({ payload, context }) => {
  const projectKey = normalizeProjectKey(payload?.projectKey || context?.extension?.project?.key);
  const jql = `project = "${projectKey}" ORDER BY updated DESC`;
  const searchResp = await asApp()
    .requestJira(route`/rest/api/3/search/jql?jql=${jql}&maxResults=12&fields=summary,description,status,priority,assignee,issuelinks,subtasks,project`);
  if (!searchResp.ok) {
    const cached = (await kvs.get(`project-audits:${projectKey}`)) || [];
    const ledger = (await kvs.get(`cert-ledger:${projectKey}`)) || [];
    return { projectKey, items: cached, metrics: aggregateProjectMetrics(cached), ledger, liveFetched: false };
  }
  const data = await searchResp.json();
  const issues = data?.issues || [];
  const results = await Promise.all(issues.map((iss) => evaluateFullIssuePayload(iss)));
  const ledger = (await kvs.get(`cert-ledger:${projectKey}`)) || [];
  return {
    projectKey,
    items: results,
    metrics: aggregateProjectMetrics(results),
    ledger: ledger.slice(0, 10),
    liveFetched: true,
  };
});

resolver.define("approveWaiver", async ({ payload, context }) => {
  const issueKey = normalizeIssueKey(payload?.issueKey || context?.extension?.issue?.key);
  const reason = String(payload?.reason || "").trim();
  if (reason.length < 8) throw new Error("Provide a concrete waiver justification (>= 8 chars).");
  const record = {
    approved: true,
    revoked: false,
    reason,
    actorId: String(context?.accountId || "jira-user"),
    updatedAt: new Date().toISOString(),
  };
  await kvs.set(`waiver:${issueKey}`, record);
  return await runAuditForIssue(issueKey);
});

resolver.define("revokeWaiver", async ({ payload, context }) => {
  const issueKey = normalizeIssueKey(payload?.issueKey || context?.extension?.issue?.key);
  await kvs.delete(`waiver:${issueKey}`);
  return await runAuditForIssue(issueKey);
});

resolver.define("postGateComment", async ({ payload, context }) => {
  const issueKey = normalizeIssueKey(payload?.issueKey || context?.extension?.issue?.key);
  const report = await runAuditForIssue(issueKey);
  const lines = [
    `Aii ShipGate Verification: GATE ${report.gate} (${report.readinessScore}% | ${report.passedCount}/${report.totalChecks} checks | Cert #${report.certificateHash})`,
    ...report.checks.map((c) => `- [${c.status}] ${c.id} ${c.title}: ${c.detail}`),
  ];
  const resp = await asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      body: {
        type: "doc",
        version: 1,
        content: lines.map((txt) => ({ type: "paragraph", content: [{ type: "text", text: txt }] })),
      },
    }),
  });
  return { commented: resp.ok, status: resp.status, report };
});

export const handler = resolver.getDefinitions();

export async function auditIssueGateFn(payload) {
  const key = payload?.issueKey || payload?.context?.jira?.issueKey;
  if (!key) return { error: "Missing issueKey input." };
  return await runAuditForIssue(key);
}

export async function listBlockedGatesFn(payload) {
  const projectKey = normalizeProjectKey(payload?.projectKey || payload?.context?.jira?.projectKey || "SCRUM");
  const jql = `project = "${projectKey}" ORDER BY updated DESC`;
  const resp = await asApp()
    .requestJira(route`/rest/api/3/search/jql?jql=${jql}&maxResults=12&fields=summary,description,status,priority,assignee,issuelinks,subtasks,project`);
  if (!resp.ok) return { projectKey, blocked: [], error: `Jira API ${resp.status}` };
  const data = await resp.json();
  const reports = await Promise.all((data?.issues || []).map((iss) => evaluateFullIssuePayload(iss)));
  const blocked = reports.filter((r) => r.gate === "FAIL");
  return {
    projectKey,
    metrics: aggregateProjectMetrics(reports),
    blockedCount: blocked.length,
    blocked: blocked.map((b) => ({
      issueKey: b.issueKey,
      summary: b.summary,
      readinessScore: b.readinessScore,
      certificateHash: b.certificateHash,
      repairActions: b.repairActions,
    })),
  };
}

export async function checkConfluenceSpecFn(payload) {
  const pageId = String(payload?.pageId || "").trim();
  if (!/^\d+$/.test(pageId)) return { error: "Valid numeric Confluence pageId is required." };
  const pages = await fetchConfluencePages([pageId]);
  if (!pages.length) return { error: `Confluence page ${pageId} not accessible.` };
  const p = pages[0];
  const hasPlaceholders = /\b(tbd|todo|placeholder|fixme)\b/i.test(`${p.title} ${p.excerpt}`);
  return {
    pageId: p.id,
    title: p.title,
    specClean: !hasPlaceholders,
    excerpt: p.excerpt,
  };
}

export async function recordGateDecisionFn(payload) {
  const issueKey = normalizeIssueKey(payload?.issueKey);
  const decision = String(payload?.decision || "").trim().toLowerCase();
  const reason = String(payload?.reason || "Recorded via Rovo/MCP workflow").trim();
  if (decision === "approve") {
    await kvs.set(`waiver:${issueKey}`, {
      approved: true,
      revoked: false,
      reason,
      actorId: "rovo-mcp-agent",
      updatedAt: new Date().toISOString(),
    });
  } else {
    await kvs.delete(`waiver:${issueKey}`);
  }
  return await runAuditForIssue(issueKey);
}

export async function getGateLedgerFn(payload) {
  const projectKey = normalizeProjectKey(payload?.projectKey || payload?.context?.jira?.projectKey || "SCRUM");
  const ledger = (await kvs.get(`cert-ledger:${projectKey}`)) || [];
  const headHash = (await kvs.get(`cert-head:${projectKey}`)) || "GENESIS";
  return {
    projectKey,
    headHash,
    entriesCount: ledger.length,
    ledger: ledger.slice(0, 15),
  };
}
