# Codegeist 2026 — Devpost Submission Copy (`Aii ShipGate`)

## Project Title
**Aii ShipGate**

## Elevator Pitch / Tagline
Fail-closed release readiness verifier (G=1), Rovo Agent, and Atlassian MCP toolset enforcing acceptance criteria, PR links, and Confluence spec checks directly inside Jira.

## Category & Bonus Tracks
- **Primary Category:** `Apps for Software Teams`
- **Bonus Track:** `Best app with Atlassian MCP` (`rovo:mcp` `shipgate-mcp` + open-source `SKILL.md` decision archaeology tools) *(or `Best Agents` — Rovo `Aii ShipGate Guardian`)*
- **Compliance:** `Runs on Atlassian` eligible (`nodejs24.x` serverless Forge + `@forge/kvs`, zero external egress)

## Built With
`atlassian-forge`, `rovo`, `atlassian-mcp`, `jira`, `confluence`, `nodejs24`

## Live Demo Workspace & Test Issues (`opptunist.atlassian.net`)
- **`SHIP-1` (`Deploy Billing Webhook v2.1`):** Demonstrates `GATE: FAIL (G=0)` catching `TBD`/`TODO` placeholders in `C1`/`C3` and missing Confluence ADR on High-priority release (`C4`).
- **`SHIP-2` (`Enforce Checkout Cache SLA under 250ms`):** Demonstrates **`C5` Spec-to-Ticket Quantitative Parity** catching `"250ms"` in Jira AC contradicting `"50ms"` in linked Confluence `ADR-01` (`pageId=425985`) — turning `GATE: FAIL (G=0)` even though `C1..C4` & `C6` pass!
- **`SHIP-3` (`Harden JWT Auth Middleware (50ms SLA)`):** Demonstrates **`GATE: PASS (G=1, 100%)`** with matching `50ms` Confluence ADR, PR link, and issued **`SHA-256` Release Certificate**.

## 3-Minute Demo Video Shot List (Public YouTube `< 5 min`)
1. **0:00–0:35 (Real Release Trap):** Open `SHIP-1` -> **Aii ShipGate Verifier** shows `GATE: FAIL (G=0)` with exact failing checks (`C1`, `C3`, `C4`).
2. **0:35–1:25 (The Hidden SLA Contradiction — `C5` Kill Shot):** Open `SHIP-2` -> PR linked, owner assigned, clean Confluence ADR linked... yet **Aii ShipGate** blocks release (`C5 FAIL`: Jira `"250ms"` vs Confluence ADR `"50ms"`!).
3. **1:25–2:10 (`G=1` Certified Ship + Audit Comment):** Open `SHIP-3` -> shows **`GATE: PASS (G=1, 100%)`** + `SHA-256` Certificate badge -> click **Post Audit Comment** to stamp Jira timeline.
4. **2:10–2:55 (Release Board + Rovo/MCP Decision Archaeology):** Switch to **ShipGate Release Board** (`SHIP`) showing live KPIs (`Ready / Blocked / Avg % / Top Blocker`), filter pills, SHA-256 Decision Archaeology Ledger, and ask **`Aii ShipGate Guardian`** (`audit-issue-gate`, `list-blocked-gates`, `get-gate-ledger`) + highlight `SKILL.md` for Claude/Cursor MCP integration.
