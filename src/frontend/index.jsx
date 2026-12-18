import React, { useEffect, useState } from "react";
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Code,
  Heading,
  Inline,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Stack,
  Text,
  Textfield,
} from "@forge/react";
import { invoke, view } from "@forge/bridge";

const IssueGatePanel = ({ initialContext }) => {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [waiverReason, setWaiverReason] = useState("");
  const [commentStatus, setCommentStatus] = useState("");

  const issueKey = initialContext?.extension?.issue?.key || "";

  const refreshAudit = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await invoke("auditCurrentIssue", { issueKey });
      setReport(res);
    } catch (e) {
      setError(String(e?.message || e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshAudit();
  }, [issueKey]);

  const handleWaive = async () => {
    setError("");
    try {
      const res = await invoke("approveWaiver", { issueKey, reason: waiverReason });
      setReport(res);
      setWaiverReason("");
    } catch (e) {
      setError(String(e?.message || e));
    }
  };

  const handleRevoke = async () => {
    setError("");
    try {
      const res = await invoke("revokeWaiver", { issueKey });
      setReport(res);
    } catch (e) {
      setError(String(e?.message || e));
    }
  };

  const handleComment = async () => {
    setCommentStatus("");
    try {
      const res = await invoke("postGateComment", { issueKey });
      setCommentStatus(res.commented ? "Posted SHA-256 audit comment to Jira issue." : `Comment failed (${res.status}).`);
      if (res.report) setReport(res.report);
    } catch (e) {
      setCommentStatus(String(e?.message || e));
    }
  };

  if (loading && !report) {
    return <Text>Running Aii ShipGate C1-C6 fail-closed verification...</Text>;
  }

  return (
    <Stack space="space.150">
      {error ? (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}

      {report ? (
        <>
          <Inline spread="space-between" alignBlock="center">
            <Inline space="space.100" alignBlock="center">
              <Lozenge appearance={report.gate === "PASS" ? "success" : "removed"}>
                {report.gate === "PASS" ? "GATE: PASS (G=1)" : "GATE: FAIL (G=0)"}
              </Lozenge>
              <Badge appearance="primary">{`${report.readinessScore}%`}</Badge>
              {report.certificateHash ? <Code>{`#${report.certificateHash}`}</Code> : null}
            </Inline>
            <Button appearance="subtle" onClick={refreshAudit} isDisabled={loading}>
              Re-Verify
            </Button>
          </Inline>

          <ProgressBar
            value={Math.max(0, Math.min(1, Number(report.readinessScore || 0) / 100))}
            appearance={report.gate === "PASS" ? "success" : "default"}
          />

          {report.waiverActive ? (
            <SectionMessage appearance="warning">
              <Text>{`Manual Waiver Active: ${report.waiver?.reason || "Approved"}`}</Text>
            </SectionMessage>
          ) : null}

          <Stack space="space.075">
            {(report.checks || []).map((chk) => (
              <Box key={chk.id} padding="space.100" backgroundColor="elevation.surface.sunken">
                <Stack space="space.050">
                  <Inline space="space.100" alignBlock="center">
                    <Lozenge appearance={chk.status === "PASS" ? "success" : "removed"}>{chk.status}</Lozenge>
                    <Text>{`${chk.id}: ${chk.title}`}</Text>
                  </Inline>
                  <Text>{chk.detail}</Text>
                </Stack>
              </Box>
            ))}
          </Stack>

          <Inline space="space.100">
            <Button appearance="primary" onClick={handleComment}>
              Post Audit Comment
            </Button>
            {report.waiverActive ? (
              <Button appearance="warning" onClick={handleRevoke}>
                Revoke Waiver
              </Button>
            ) : null}
          </Inline>

          {commentStatus ? <Text>{commentStatus}</Text> : null}

          {!report.waiverActive && report.gate === "FAIL" ? (
            <Stack space="space.075">
              <Textfield
                placeholder="Explicit waiver reason (e.g. Verified in staging run #44)"
                value={waiverReason}
                onChange={(e) => setWaiverReason(e?.target?.value ?? "")}
              />
              <Button appearance="default" onClick={handleWaive}>
                Approve Manual Gate Waiver
              </Button>
            </Stack>
          ) : null}
        </>
      ) : null}
    </Stack>
  );
};

const ProjectGateBoard = ({ initialContext }) => {
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filterMode, setFilterMode] = useState("all");
  const projectKey = initialContext?.extension?.project?.key || "";

  const refreshBoard = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await invoke("listProjectGates", { projectKey });
      setBoard(res);
    } catch (e) {
      setError(String(e?.message || e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshBoard();
  }, [projectKey]);

  const allItems = board?.items || [];
  const filteredItems = allItems.filter((it) => {
    if (filterMode === "blocked") return it.gate !== "PASS";
    if (filterMode === "ready") return it.gate === "PASS";
    return true;
  });
  const m = board?.metrics || {};

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Heading size="medium">{`Aii ShipGate Release Board — ${projectKey}`}</Heading>
        <Button appearance="primary" onClick={refreshBoard} isDisabled={loading}>
          Scan Project Issues
        </Button>
      </Inline>

      {board ? (
        <>
          <Inline space="space.150" alignBlock="center">
            <Box padding="space.100" backgroundColor="elevation.surface.sunken">
              <Text>{`Ready (G=1): ${m.readyCount ?? 0} / ${m.total ?? allItems.length} (${m.readyPct ?? 0}%)`}</Text>
            </Box>
            <Box padding="space.100" backgroundColor="elevation.surface.sunken">
              <Text>{`Blocked (G=0): ${m.blockedCount ?? 0}`}</Text>
            </Box>
            <Box padding="space.100" backgroundColor="elevation.surface.sunken">
              <Text>{`Avg Readiness: ${m.avgScore ?? 0}%`}</Text>
            </Box>
            <Box padding="space.100" backgroundColor="elevation.surface.sunken">
              <Text>{`Top Blocker: ${m.topBlocker || "None"}`}</Text>
            </Box>
          </Inline>

          <Inline space="space.100">
            <Button appearance={filterMode === "all" ? "primary" : "subtle"} onClick={() => setFilterMode("all")}>
              {`All (${allItems.length})`}
            </Button>
            <Button appearance={filterMode === "blocked" ? "primary" : "subtle"} onClick={() => setFilterMode("blocked")}>
              {`Blocked (${m.blockedCount ?? 0})`}
            </Button>
            <Button appearance={filterMode === "ready" ? "primary" : "subtle"} onClick={() => setFilterMode("ready")}>
              {`Ship Ready (${m.readyCount ?? 0})`}
            </Button>
          </Inline>

          <Stack space="space.100">
            {filteredItems.map((item) => (
              <Box key={item.issueKey} padding="space.150" backgroundColor="elevation.surface.raised">
                <Stack space="space.050">
                  <Inline spread="space-between" alignBlock="center">
                    <Inline space="space.100" alignBlock="center">
                      <Lozenge appearance={item.gate === "PASS" ? "success" : "removed"}>{item.gate}</Lozenge>
                      <Text>{`${item.issueKey} — ${item.summary}`}</Text>
                      {item.certificateHash ? <Code>{`#${item.certificateHash}`}</Code> : null}
                    </Inline>
                    <Badge appearance="primary">{`${item.readinessScore}%`}</Badge>
                  </Inline>
                  {item.repairActions?.length ? (
                    <Text>{`Fixes needed: ${item.repairActions.join(" | ")}`}</Text>
                  ) : (
                    <Text>All 6 fail-closed release checks passed (G=1 Certified).</Text>
                  )}
                </Stack>
              </Box>
            ))}
          </Stack>

          {(board.ledger || []).length ? (
            <Box padding="space.150" backgroundColor="elevation.surface.sunken">
              <Stack space="space.050">
                <Heading size="small">SHA-256 Decision Archaeology Ledger</Heading>
                {board.ledger.slice(0, 5).map((entry) => (
                  <Text key={`${entry.issueKey}-${entry.certificateHash}`}>
                    {`${entry.issueKey} -> ${entry.gate} (${entry.readinessScore}%) | cert #${entry.certificateHash} (prev #${entry.prevChainHash})`}
                  </Text>
                ))}
              </Stack>
            </Box>
          ) : null}
        </>
      ) : (
        <Text>Loading project release checks...</Text>
      )}

      {error ? (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
    </Stack>
  );
};

const App = () => {
  const [ctx, setCtx] = useState(null);
  useEffect(() => {
    view.getContext().then(setCtx);
  }, []);

  if (!ctx) return <Text>Initializing Aii ShipGate...</Text>;
  const extType = String(ctx?.extension?.type || "");
  return extType.includes("projectPage") ? <ProjectGateBoard initialContext={ctx} /> : <IssueGatePanel initialContext={ctx} />;
};

ForgeReconciler.render(<App />);
