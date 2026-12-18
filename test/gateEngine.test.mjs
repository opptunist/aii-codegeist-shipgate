import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregateProjectMetrics,
  computeCertificateHash,
  detectSpecContradictions,
  evaluateIssueGate,
  extractAdfText,
  extractConfluencePageIds,
} from "../src/gateEngine.js";

test("extractAdfText handles nested Jira ADF nodes cleanly", () => {
  const adf = {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Acceptance Criteria:" }] },
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "text", text: "Pass npm test" }] }] },
    ],
  };
  const out = extractAdfText(adf);
  assert.match(out, /Acceptance Criteria/);
  assert.match(out, /Pass npm test/);
});

test("extractConfluencePageIds parses links from text and remoteLinks", () => {
  const ids = extractConfluencePageIds(
    "See https://example.atlassian.net/wiki/spaces/ENG/pages/12345678/ADR",
    [{ object: { url: "https://example.atlassian.net/wiki/pages/viewpage.action?pageId=987654" } }],
  );
  assert.deepEqual(ids.sort(), ["12345678", "987654"]);
});

test("evaluateIssueGate fails closed when blockers, placeholders, or missing owner exist", () => {
  const res = evaluateIssueGate({
    key: "DEV-42",
    fields: {
      summary: "Deploy billing webhook",
      description: "TBD finish later",
      priority: { name: "High" },
      status: { name: "In Review" },
      assignee: null,
      issuelinks: [{ type: { inward: "is blocked by" }, inwardIssue: { key: "DEV-11", fields: { status: { name: "In Progress", statusCategory: { key: "indeterminate" } } } } }],
      subtasks: [],
    },
  });
  assert.equal(res.gate, "FAIL");
  assert.equal(res.gateValue, 0);
  assert.equal(res.totalChecks, 6);
  assert.ok(res.repairActions.length >= 4);
  assert.match(res.certificateHash, /^[0-9a-f]{16}$/);
});

test("evaluateIssueGate returns G=1 PASS when all 6 hard constraints clear", () => {
  const res = evaluateIssueGate(
    {
      key: "DEV-99",
      fields: {
        summary: "Harden auth middleware",
        description: "Acceptance Criteria:\n- [x] Enforce p99 latency under 50ms for JWT verify\n- [x] Verified pytest + rollback plan via canary flag",
        priority: { name: "High" },
        status: { name: "Ready for Release" },
        assignee: { accountId: "acc-1", displayName: "Aswin V" },
        issuelinks: [{ type: { inward: "is blocked by" }, inwardIssue: { key: "DEV-10", fields: { status: { name: "Done", statusCategory: { key: "done" } } } } }],
        subtasks: [],
      },
    },
    [{ object: { url: "https://github.com/org/repo/pull/14" } }],
    [{ id: "12345678", title: "Auth ADR", excerpt: "Approved security boundary with 50ms JWT verification target." }],
  );
  assert.equal(res.gate, "PASS");
  assert.equal(res.gateValue, 1);
  assert.equal(res.readinessScore, 100);
  assert.equal(res.repairActions.length, 0);
  assert.match(res.certificateHash, /^[0-9a-f]{16}$/);
});

test("detectSpecContradictions catches quantitative SLA mismatch between Jira AC and Confluence ADR (C5)", () => {
  const issue = {
    key: "DEV-77",
    fields: {
      summary: "Cache checkout query",
      description: "Acceptance Criteria:\n- [x] Guarantee API latency under 50ms at p99\n- [x] Verified canary rollback",
      priority: { name: "High" },
      status: { name: "In Review" },
      assignee: { accountId: "acc-1", displayName: "Aswin V" },
      issuelinks: [],
      subtasks: [],
    },
  };
  const pages = [{ id: "55555", title: "Checkout SLA ADR", excerpt: "Service contract sets API latency threshold to 250ms under peak load." }];
  const mismatches = detectSpecContradictions(issue.fields.description, pages);
  assert.ok(mismatches.length >= 1);
  const res = evaluateIssueGate(issue, [{ object: { url: "https://github.com/org/repo/pull/88" } }], pages);
  assert.equal(res.gate, "FAIL");
  assert.equal(res.checks.find((c) => c.id === "C5")?.status, "FAIL");
});

test("computeCertificateHash is deterministic and aggregateProjectMetrics computes topBlocker", () => {
  const h1 = computeCertificateHash({ issueKey: "D-1", gateValue: 1, readinessScore: 100, passedCount: 6, totalChecks: 6, waiverActive: false }, "GENESIS");
  const h2 = computeCertificateHash({ issueKey: "D-1", gateValue: 1, readinessScore: 100, passedCount: 6, totalChecks: 6, waiverActive: false }, "GENESIS");
  const h3 = computeCertificateHash({ issueKey: "D-1", gateValue: 0, readinessScore: 83, passedCount: 5, totalChecks: 6, waiverActive: false }, h1);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);

  const metrics = aggregateProjectMetrics([
    { gate: "PASS", readinessScore: 100, checks: [{ id: "C1", status: "PASS" }] },
    { gate: "FAIL", readinessScore: 50, checks: [{ id: "C3", status: "FAIL" }, { id: "C6", status: "FAIL" }] },
    { gate: "FAIL", readinessScore: 67, checks: [{ id: "C3", status: "FAIL" }] },
  ]);
  assert.equal(metrics.total, 3);
  assert.equal(metrics.readyCount, 1);
  assert.equal(metrics.blockedCount, 2);
  assert.equal(metrics.topBlocker, "C3 (2)");
});
