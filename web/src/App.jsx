import React, { useCallback, useEffect, useRef, useState } from "react";
import ShelfLink from "./components/ShelfLink.jsx";
import VerifyMark from "./components/VerifyMark.jsx";
import TopMenu, { applyFontSize } from "./top-menu/TopMenu.jsx";
// Opened from Customer Agent LAB (UC20 routes here): strip + header Back only; no scenario or vertical is preselected.
import ReturnLink from "./return-link/ReturnLink.jsx";
import { workspaceId } from "./lib/api.js";
import { getDiagram, getEvent, getHealth, getInfo, getJoin, getMode, getScenarios, postMode, postReset, runScenario, searchEvents, verifyChain } from "./lib/api.js";
import { plural, safe } from "./lib/format.js";
import EventsTab from "./components/EventsTab.jsx";
import Flow, { startPositions } from "./components/Flow.jsx";
import IntegrityTab from "./components/IntegrityTab.jsx";
import RawEvent from "./components/RawEvent.jsx";
import RetentionTab from "./components/RetentionTab.jsx";
import Story from "./components/Story.jsx";
import ToolsTab from "./components/ToolsTab.jsx";
import WhoPanel from "./components/WhoPanel.jsx";
import PrivilegeCheck from "./privilege-check/PrivilegeCheck.jsx";
import TalkTrackDialog from "./talk-track/TalkTrackDialog.jsx";
import HelpDialog from "./help-dialog/HelpDialog.jsx";
import ModeModal from "./mode-modal/ModeModal.jsx";
import { HELP_SECTIONS } from "./helpContent";
import talkTrackData from "../../content/talk-track.json";

const initialTheme = () => {
  const t = safe(() => localStorage.getItem("aat-theme"), null);
  return ["auto", "light", "dark"].includes(t) ? t : "auto";
};
const initialFont = () => { const f = safe(() => localStorage.getItem("aat.font"), null); return ["S", "M", "L"].includes(f) ? f : "M"; };
const FALLBACK_LIVE_REFUSAL = "Live mode is not available in this app: it has no live audit source to connect to, and everything shown is a seeded mock. The page stays in mock mode.";
const TABS = [["story", "Story"], ["events", "Events"], ["retention", "Retention"], ["tools", "Tools"], ["integrity", "Integrity"], ["diagram", "Diagram"]];
const isTyping = (t) => !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);

export default function App() {
  const [theme, setTheme] = useState(initialTheme);
  const [fontStep, setFontStep] = useState(initialFont);
  const [presenter, setPresenter] = useState(false);
  const [talkOpen, setTalkOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [tab, setTab] = useState("story");
  const [info, setInfo] = useState(null);
  const [health, setHealth] = useState(null);
  const [scenarios, setScenarios] = useState([]);
  const [scenarioId, setScenarioId] = useState("");
  const [join, setJoin] = useState(null);
  const [joinError, setJoinError] = useState("");
  const [raw, setRaw] = useState(null);
  const [rawError, setRawError] = useState("");
  const [sim, setSim] = useState(null);
  const [diagram, setDiagram] = useState(null);
  const [diagramError, setDiagramError] = useState("");
  const [boxes, setBoxes] = useState(null); // lifted so box positions survive a tab switch
  const [epoch, setEpoch] = useState(0);
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [liveNote, setLiveNote] = useState("");
  const [modeBusy, setModeBusy] = useState(false);
  const source = info?.source ?? "mock";
  const realAvailable = info ? info.realAvailable !== false : false;
  const realReason = info?.realReason || FALLBACK_LIVE_REFUSAL;
  const [storyNow, setStoryNow] = useState(-1);
  const scenarioRef = useRef("");
  const whoHeading = useRef(null);
  const rawHeading = useRef(null);

  useEffect(() => {
    if (theme === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
    safe(() => localStorage.setItem("aat-theme", theme));
  }, [theme]);

  useEffect(() => {
    applyFontSize(fontStep);
    safe(() => localStorage.setItem("aat.font", fontStep));
  }, [fontStep]);

  // Presenter mode: P toggles, Escape leaves. Keys typed into a field, held keys and any chord with Ctrl, Meta or Alt are ignored.
  useEffect(() => {
    const on = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || isTyping(e.target)) return;
      if (e.key === "p" || e.key === "P") setPresenter((v) => !v);
      else if (e.key === "Escape") setPresenter(false);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const refreshInfo = useCallback(() => getInfo().then(setInfo, () => setInfo(null)), []);
  // Rule 19: switching is a server call (POST /api/mode), then the page reloads its data so every view
  // reflects the mode the server answered with. A refused switch shows the server's reason.
  const switchMode = useCallback(async (next) => {
    if (modeBusy) return;
    setModeBusy(true);
    try {
      await postMode(next);
      setLiveNote("");
      await refreshInfo();
    } catch (e) {
      setLiveNote(e.message || realReason);
    } finally {
      setModeBusy(false);
    }
  }, [modeBusy, refreshInfo, realReason]);
  useEffect(() => {
    getHealth().then(setHealth, () => setHealth({ unreachable: true }));
    refreshInfo();
    getScenarios().then((d) => { setScenarios(d.scenarios); setScenarioId(d.scenarios[0]?.id || ""); }, (e) => setError(`Could not load the scenarios: ${e.message}`));
    getDiagram().then((d) => { setDiagram(d.diagram); setBoxes(startPositions(d.diagram)); }, (e) => setDiagramError(e.message));
  }, [refreshInfo]);

  const openRaw = useCallback(async (id) => {
    setRawError(""); setRaw(null);
    try { setRaw(await getEvent(id)); } catch (e) { setRawError(`Could not load ${id}: ${e.message}`); }
    setTimeout(() => rawHeading.current?.focus(), 0);
  }, []);

  const loadJoin = useCallback(async (q, focus = false) => {
    setJoinError("");
    try { const j = await getJoin(q); setJoin(j); if (focus) setTimeout(() => whoHeading.current?.focus(), 0); return j; } catch (e) { setJoin(null); setJoinError(`Join failed: ${e.message}`); return null; }
  }, []);

  const joinFromEvent = (ev) => { setTab("story"); loadJoin(ev.traceId ? { traceId: ev.traceId } : { eventId: ev.id }, true); };

  // One real pass: run the scenario, query the audit tool for it, join it, verify the chain.
  const go = useCallback(async ({ force = false, identity, scenarioId } = {}) => {
    const selectedScenario = scenarioId || scenarioRef.current;
    if ((busy && !force) || !selectedScenario) return null;
    setBusy(true); setError(""); setMessage("Running");
    try {
      const run = await runScenario(selectedScenario);
      const title = scenarios.find((s) => s.id === selectedScenario)?.title || selectedScenario;
      let query;
      if (run.traceId) {
        const r = await searchEvents({ traceId: run.traceId, days: 7, limit: 200 });
        query = { tool: "search_audit_activities", argLabel: `traceId=${run.traceId.slice(0, 8)}...`, count: r.count, clamped: r.clamped };
      } else {
        await getEvent(run.focusEventId);
        query = { tool: "get_audit_activity", argLabel: `activityId=${run.focusEventId}`, count: 1, clamped: false };
      }
      const j = await loadJoin(run.traceId ? { traceId: run.traceId } : { eventId: run.focusEventId }, false);
      const verify = await verifyChain();
      await refreshInfo();
      setRaw(null);
      const result = j ? { run, join: j, query, verify, scenarioTitle: title } : null;
      setSim(result);
      setMessage(j && identity ? `Reran "${title}" with ${identity === "shared" ? "one shared role" : "own identity per agent"}.` : j ? `Ran "${title}": ${plural(run.eventIds.length, "event")} joined into ${`${j.timeline.length} timeline ${j.timeline.length === 1 ? "entry" : "entries"}`}${j.orphan ? ", ORPHANED (no correlation id)" : ""}, ${plural(j.gaps.length, "gap")}.` : "");
      return result;
    } catch (e) { setMessage(""); setError(`Run failed: ${e.message}`); return null; } finally { if (!force) setBusy(false); }
  }, [busy, scenarios, loadJoin, refreshInfo]);

  const reset = async (vertical, identity) => {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await postReset({ vertical, identity });
      if (typeof vertical === "string") setScenarios((await getScenarios()).scenarios);
      setJoin(null); setJoinError(""); setRaw(null); setRawError(""); setSim(null); setStoryNow(-1);
      if (diagram) setBoxes(startPositions(diagram));
      setEpoch((n) => n + 1); setResetKey((n) => n + 1);
      await refreshInfo();
      setMessage("Reset: a fresh seeded store and a new hash chain. Diagram boxes are back where they started.");
      // Reuse the complete Run/query/join/verify flow; force bypasses only the reset's own busy lock.
      if (identity) await go({ force: true, identity, scenarioId });
    } catch (e) { setError(`Reset failed: ${e.message}`); } finally { setBusy(false); }
  };
  const chooseIdentity = (next) => reset(info?.vertical ?? "airlines", next);

  const setThemePersist = (t) => { setTheme(t); safe(() => localStorage.setItem("aat-theme", t)); };
  const scenario = scenarios.find((s) => s.id === scenarioId);
  scenarioRef.current = scenarioId;
  const counts = {
    sources: sim ? sim.run.eventIds.length : undefined,
    normalizer: sim ? sim.join.timeline.length : undefined,
    store: info?.events, tools: sim ? sim.query.count : undefined, join: sim ? sim.join.timeline.length : undefined,
  };
  const rawPane = <RawEvent event={raw} error={rawError} headingRef={rawHeading} onJoin={joinFromEvent} onClose={() => { setRaw(null); setRawError(""); }} />;

  return (
    <div className={presenter ? "app app--presenter" : "app"} data-testid="app">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <header className="shell-bar">
        <span className="shell-brand">
          <span className="shell-logo" aria-hidden="true">AAT</span>
          <h1>{info?.customer?.brand?.title ?? "Agent Audit Trail"}</h1>
          <span className="shell-badge shell-badge--demo" data-testid="mode-badge">DEMO<span className="sr-only">: seeded synthetic events, nothing real</span></span>
          <span className={info?.mode === "real" ? "shell-badge shell-badge--real" : "shell-badge"} data-testid="mode-header"><span className="sr-only">mode: </span>{info?.mode ?? "mock"}</span>
        </span>
        <nav aria-label="Views" className="shell-nav">
          {TABS.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={tab === id ? "page" : undefined} onClick={(e) => { e.preventDefault(); setTab(id); }}>{label}</a>)}
        </nav>
        <TopMenu
          mode={{ value: source === "real" ? "real" : "mock", onChange: switchMode, realAvailable, realHint: realReason }}
          vertical={{ value: info?.vertical ?? "airlines", onChange: (v) => reset(v), options: info?.verticals ?? ["airlines"] }}
          theme={{ value: theme, onChange: setThemePersist }}
          fontSize={{ value: fontStep, onChange: setFontStep }}
          present={{ active: presenter, onToggle: () => setPresenter((p) => !p), label: "Presenter mode (P)" }}
          talkTrack={{ active: talkOpen, onToggle: () => setTalkOpen((v) => !v) }}
          help={{ onClick: () => setHelpOpen(true), title: "What this lab is, and what is simulated" }}
          version={info?.version || null}
          onReset={() => reset()}
        >
          <ShelfLink headers={() => ({ "X-Workspace-Id": workspaceId() })} />
          <VerifyMark id="agent-audit-trail-lab" headers={() => ({ "X-Workspace-Id": workspaceId() })} />
          <ReturnLink app="agent-audit-trail" variant="header" />
        </TopMenu>
      </header>
      <main id="main" tabIndex={-1} className="page">
        <ReturnLink app="agent-audit-trail" />
        {health?.unreachable && <p className="notice" role="alert">Cannot reach the API. Is the server running?</p>}
        {health && !health.unreachable && health.state !== "ready" && <p className="notice" role="alert">Server health is {health.state}. Run <code>npm run doctor</code>.</p>}

        <PrivilegeCheck />
        <p className="notice" role="status" aria-live="polite" data-testid="live-note" hidden={!liveNote}>{liveNote}</p>
        <section className="card picker" aria-label="Run a scenario">
          <h2 className="picker__title"><span className="step-num" data-n="1" aria-hidden="true"></span>Run a scenario</h2>
          <label htmlFor="scenario-select">Scenario</label>
          <div className="field">
            <select id="scenario-select" value={scenarioId} onChange={(e) => setScenarioId(e.target.value)} disabled={!scenarios.length}>
              {scenarios.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
          </div>
          <label htmlFor="vertical-select">Cast</label>
          <div className="field">
            <select id="vertical-select" value={info?.vertical ?? "airlines"} onChange={(e) => reset(e.target.value)} disabled={!info?.verticals}>
              {(info?.verticals ?? ["airlines"]).map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
          <div className="identity-control">
            <span className="identity-label" id="identity-label">Agent identity</span>
            <div className="seg identity-segment" role="group" aria-labelledby="identity-label" aria-describedby="identity-help identity-source">
              {[{ id: "own", label: "Own identity per agent" }, { id: "shared", label: "One shared role" }].map((option) => (
                <button key={option.id} type="button" className={info?.identity === option.id ? "identity-selected" : undefined} aria-pressed={info?.identity === option.id} onClick={() => chooseIdentity(option.id)} aria-disabled={busy ? "true" : undefined}>{option.label}</button>
              ))}
            </div>
            <p id="identity-help" className="small muted">Before/after illustration. AWS describes this as the problem its IAM agent and workload identity (preview, 2026-12) solves; Ping gives each agent its own identity (Agent Registry keys, Federated Identity). Events are synthetic.</p>
            <p id="identity-source" className="small muted">Source: AWS What's New, 2026-12, “AWS IAM announces support for agent and workload identity (preview)”.</p>
          </div>
          {/* aria-disabled, not disabled: a disabled button drops keyboard focus to the page while the run is in flight. */}
          {/* ui-pattern: allow P9 Run is primary only on Story and Retention (no view action there); on Events, Diagram, Integrity and Tools it is plain and the view action is the one primary */}
          <button type="button" className={tab === "story" || tab === "retention" ? "primary" : undefined} onClick={() => go({})} aria-disabled={busy || !scenarioId ? "true" : undefined}>Run</button>
          {scenario && <p className="desc" data-testid="scenario-story"><span>{scenario.story}</span> <strong className="muted">Lesson: {scenario.lesson}</strong></p>}
        </section>
        <div role="status" aria-live="polite" className="scan-status" data-testid="run-status">{message}</div>
        {error && <p className="alert" role="alert">{error}</p>}

        {tab === "story" && (
          <div className="workspace">
            <WhoPanel num={2} join={join} error={joinError} onOpen={openRaw} headingRef={whoHeading} />
            {rawPane}
          </div>
        )}
        {tab === "events" && (
          <div className="workspace workspace--wide">
            <EventsTab epoch={epoch} onOpen={openRaw} selectedId={raw?.id} />
            {rawPane}
          </div>
        )}
        {tab === "retention" && <RetentionTab epoch={epoch} />}
        {tab === "tools" && <ToolsTab epoch={epoch} />}
        {tab === "integrity" && <IntegrityTab epoch={epoch} />}
        {tab === "diagram" && <div className="duo">
          <Flow diagram={diagram} error={diagramError} boxes={boxes} setBoxes={setBoxes} sim={sim} counts={counts} scenarioTitle={scenario?.title} busy={busy} resetKey={resetKey} onSimulate={go} onStep={setStoryNow} />
          <Story active={storyNow} />
        </div>}
        {tab !== "diagram" && <Story active={-1} />}
      </main>
      <ModeModal
        storageKey="aat-mode"
        mode={info ? source : null}
        lines={{
          mock: `Every event here is synthetic and seeded, every token shown is mock-issued, and nothing leaves this machine. The retention figure (about ${info?.retentionDays ?? 7} days) is UNVERIFIED.`,
          real: `Real here only turns on the Privilege gateway check, which calls your live gateway with an agent key. The audit events and tokens stay synthetic and seeded, and the retention figure (about ${info?.retentionDays ?? 7} days) is UNVERIFIED.`,
        }}
      />
      <HelpDialog isOpen={helpOpen} onClose={() => setHelpOpen(false)} sections={HELP_SECTIONS} docsUrl="https://github.com/curtismu7/agent-audit-trail-LAB#readme" />
      <TalkTrackDialog
        isOpen={talkOpen}
        onClose={() => setTalkOpen(false)}
        title={talkTrackData.title}
        talk={[
          ...(talkTrackData.sayFirst ? [{ id: "say-first", title: "Say first", say: talkTrackData.sayFirst }] : []),
          ...talkTrackData.steps,
          { id: "close", title: "Close", say: talkTrackData.close },
        ]}
      />
    </div>
  );
}
