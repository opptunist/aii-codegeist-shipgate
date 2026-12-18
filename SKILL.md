---
name: aii-shipgate-mcp
description: Fail-closed Jira & Confluence release gatekeeper (`G=1` certificate, C1-C6 quantitative spec parity, blocker scan, and SHA-256 decision archaeology ledger) exposed via Atlassian MCP (`shipgate-mcp`).
---

# Aii ShipGate — Atlassian MCP Skill Guide

Use these **5 fail-closed release verification tools** exposed via Atlassian `rovo:mcp` (`shipgate-mcp`) before approving any PR merge, release candidate, or Jira workflow transition.

## Protocol for AI Coding Agents (Claude, Cursor, Antigravity)
1. **Before Coding / Starting Sprint:**
   - Call `list-blocked-gates(projectKey)` to pull every failing release ticket (`G=0`) with deterministic `C1..C6` repair steps.
2. **Verify Linked Architecture Specs:**
   - Call `cross-check-confluence-spec(pageId)` on any referenced Confluence ADR/runbook page to ensure no unresolved `TBD`/`TODO`/`FIXME` markers remain.
3. **Run Full `C1..C6` Fail-Closed Audit + Fact Parity:**
   - Call `audit-issue-gate(issueKey)` to check:
     - `C1`: Structured acceptance criteria, `>= 40` chars, zero placeholders
     - `C2`: Zero open inbound blockers or incomplete subtasks
     - `C3`: Linked Pull Request URL or test/rollback evidence
     - `C4`: Confluence spec completeness
     - `C5`: **Quantitative Ticket <-> Confluence SLA/Metric Parity** (flags contradictory numeric claims such as `"50ms"` vs `"200ms"`)
     - `C6`: Assigned owner accountability
   - Only consider an issue **`SHIP READY`** when `gate === "PASS"` (`gateValue === 1`) and `certificateHash` is issued.
4. **Decision Archaeology & Override Audit:**
   - Call `get-gate-ledger(projectKey)` to inspect the SHA-256 hash-chained history of `G=1` certificates and manual waivers across releases.
   - Only call `record-gate-decision(issueKey, decision, reason)` after explicit human sign-off with a concrete justification (`>= 8` characters).
