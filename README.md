# Aii ShipGate — Fail-Closed Release Gate, Fact-Parity Verifier & Rovo/MCP Agent (Codegeist 2026)

## Install for judges (Forge installation link)

**Install Aii ShipGate on your Jira/Confluence site:** https://developer.atlassian.com/console/install/e1af1b01-d2fe-4da3-9b2b-654dbdb18aef?signature=AYABeJM%2FpWZoM0xc0h4%2Fk6chon0AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB80jOFe4UKMPQxElU1tY1TAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLS3Z4YUylKlipk0yAIBEIA7R1xpy5diUqmtKveE%2FwTwVIbqO%2F84TvYs1PeweC9YAoKvPCAVAI%2FLNOXFlJIp7dughlPitKyGnnAq8SEAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGrAmLB099d4wBHmL%2FHWf%2BKAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM6t4g8n0PnvTCePqiAgEQgDseYFyXm48Kh%2BJZGJ8AXxEFkq2Q5ufyp%2BWHbvMviGsMfepNfLR3F8%2BORy%2B7I5XTCOSwfyVaZ8crp4C2wAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAWnuHWo25s54ADjBSQxlJTMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwuSIm%2BByHqwSrF8o0CARCAO3%2B4wqbXahs39%2FkhdsIRTNRLaNflNJuLIo%2BR%2BITEf%2FveaFSj4bBNNYbXnzOoVlSPW1FdlIy2XlrJubkcAgAAAAAMAAAQAAAAAAAAAAAAAAAAAMbM4XK6DA9fF0CRf6nq9bP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ4qJ40pnQoL0e1jgMIlGWvMwKdjYoR%2FcmEtZy9fBGilTWXUc%2FiNr1O0GYnLEyJm7zFfxcCcWH5xhFI%2BYj7OiQp%2BSo%3D&product=confluence&product=jira


**Primary Category:** Apps for Software Teams (`$15,000` First Place)  
**Bonus Prize:** `Best App with Atlassian MCP` (`rovo:mcp` + `SKILL.md`) / `Best Agents` (`Aii ShipGate Guardian`) · **`Runs on Atlassian` Eligible (`nodejs24.x` serverless)**  
**App ID:** `ari:cloud:ecosystem::app/e1af1b01-d2fe-4da3-9b2b-654dbdb18aef`  
**Deadline:** December 22, 2026 @ 12:00 PM PST (`https://codegeist2026.devpost.com/`)

---

## Architecture (`v2.3.0` — 100% Serverless Forge + `@forge/kvs`)

`Aii ShipGate` enforces a fail-closed **`G = 1` vs `G = 0`** software release gate inside Jira & Confluence with zero external servers, zero egress, and tamper-evident SHA-256 certificates:

1. **Jira Issue Panel (`shipgate-issue-panel`, UI Kit `@forge/react`):**
   - Evaluates **6 deterministic hard release constraints (`C1..C6`)**:
     - `C1`: Structured acceptance criteria (`>= 40` chars) & zero `TBD`/`TODO`/`FIXME` placeholder markers in Jira ADF.
     - `C2`: Zero unresolved inbound blockers (`issuelinks`) or incomplete subtasks.
     - `C3`: Linked Pull Request URL (`GitHub`/`Bitbucket`/`GitLab`) or verified test/rollback evidence (rejects placeholder strings).
     - `C4`: Cross-checks linked Confluence spec/ADR pages via `@forge/api` (`requestConfluence`) for unresolved placeholders and enforces ADR linkage on High/Critical/P0/P1 issues.
     - `C5`: **Spec-to-Ticket Quantitative Parity** — deterministically detects unit-scoped SLA/metric contradictions between Jira acceptance criteria and linked Confluence specs (e.g., Jira `"250ms"` vs Confluence ADR `"50ms"`).
     - `C6`: Assigned owner accountability.
   - Issues a deterministic **`SHA-256` Release Certificate (`#certificateHash`)**, supports 1-click Jira Audit Comment posting, and records audited manual waivers in `@forge/kvs`.
2. **Executive Release Board (`shipgate-project-page`):**
   - Hydrates `remoteLinks` + Confluence pages across the project, displays live KPI cards (`Ready G=1`, `Blocked G=0`, `Avg Readiness %`, `Top Blocker`), filter pills (`All | Blocked | Ship Ready`), and a **SHA-256 Decision Archaeology Ledger**.
3. **Rovo Agent (`Aii ShipGate Guardian`) + Atlassian MCP (`shipgate-mcp`) + [`SKILL.md`](./SKILL.md):**
   - Exposes **5 typed MCP tools / Rovo actions**: `audit-issue-gate`, `list-blocked-gates`, `cross-check-confluence-spec`, `get-gate-ledger` (Decision Archaeology), and `record-gate-decision`.

---

## Run Tests & Deploy

```powershell
node --test test/gateEngine.test.mjs
forge.cmd lint
forge.cmd deploy -e production --non-interactive
forge.cmd install -e production -s opptunist.atlassian.net -p jira --confirm-scopes --non-interactive
forge.cmd install -e production -s opptunist.atlassian.net -p confluence --confirm-scopes --non-interactive
```

**Test run (2026-12-22, node v26.15.1):** `node --test test/gateEngine.test.mjs` → **6/6 pass, 0 fail**.

## Install for judges

- **App ID** `ari:cloud:ecosystem::app/e1af1b01-d2fe-4da3-9b2b-654dbdb18aef` · runtime `nodejs24.x` · scopes: `read:jira-work`, `write:jira-work`, `read:page:confluence`, `read:content.metadata:confluence`, `storage:app` (no `manage:jira-project`).
- **Install link:** Forge sharing link (developer console → *Distribution* → *Sharing with anyone*) for the Production environment — installs on any Jira + Confluence Cloud site.
- **Or deploy your own copy** on a free Atlassian Cloud developer site (`https://go.atlassian.com/cloud-dev`):

```bash
npm install
export FORGE_EMAIL='you@example.com'
export FORGE_API_TOKEN='<token from id.atlassian.com/manage-profile/security/api-tokens>'
npx forge login
npx forge register        # prints a new app id — replace manifest.yml app.id
npx forge lint
npx forge deploy -e production
npx forge install -e production -s <your-site>.atlassian.net -p jira --confirm-scopes
npx forge install -e production -s <your-site>.atlassian.net -p confluence --confirm-scopes
```

## License

MIT — see [LICENSE](./LICENSE).
