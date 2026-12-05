import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App.jsx";
import { setJsonView } from "../components/JsonPane.jsx";
import { diagramFixture, joinFixture } from "./fixtures.js";

const SCEN = { scenarios: [{ id: "normal-purchase", title: "Normal purchase", story: "S", lesson: "L" }, { id: "orphaned-event", title: "Orphaned", story: "S2", lesson: "L2" }] };
const EVENTS = { total: 1, count: 1, clamped: false, note: null, nextCursor: null, events: [{ id: "ev-1", recordedAt: "2026-10-21T12:00:00.000Z", source: "gateway", type: "gateway.decision", traceId: null, sessionId: null, subject: null, actor: null, tool: null, decision: null, summary: "an event", flags: [] }] };
const SUMMARY = { windowDays: 7, total: 1, traces: 0, orphaned: 1, bySource: { gateway: 1 }, byType: {} };
const calls = [];
function route(url, init) {
  calls.push([init?.method || "GET", url]);
  const body = (o, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => o });
  if (url === "/api/health") return body({ state: "ready" });
  if (url === "/api/info") return body({ mode: "mock", source: "mock", realAvailable: false, realReason: "Live mode is not available in this app: no live audit source (server answer).", modes: { mock: true, live: false }, liveRefusal: "Live mode is not available in this app: no live audit source (from the server).", retentionDays: 7, events: 5, version: "0.1.0" });
  if (url.startsWith("/api/diagram")) return body({ names: ["audit-flow"], diagram: diagramFixture() });
  if (url === "/api/scenarios") return body(SCEN);
  if (url.endsWith("/run")) return body({ traceId: "a".repeat(32), focusEventId: "ev-1", eventIds: ["ev-1", "ev-2"] });
  if (url.startsWith("/api/events/summary")) return body(SUMMARY);
  if (url.startsWith("/api/events/ev-")) return body({ id: "ev-1", source: "gateway", type: "gateway.decision", flags: [], raw: { k: "v" } });
  if (url.startsWith("/api/events")) return body(EVENTS);
  if (url.startsWith("/api/join")) return body(joinFixture());
  if (url === "/api/chain/verify") return body({ ok: true, length: 5, headSeq: 5, headHash: "ab".repeat(32) });
  if (url.startsWith("/api/retention-demo")) return body({ retentionDays: 7, naiveUpstream: { windowDays: 30, count: 0, note: "silently empty" }, auditTool: { windowDays: 7, count: 5, clamped: true, note: "clamped to 7 days" }, storedBeyondRetention: 1 });
  if (url === "/api/reset") return body({ ok: true });
  if (url === "/api/chain/tamper-demo") return body({ kind: "edit", change: { seq: 3, field: "event.actor", from: "agent-a", to: "agent-forged" }, before: { ok: true, length: 5 }, after: { ok: false, length: 5, firstBadSeq: 3, reason: "hash mismatch" }, liveStoreVerify: { ok: true, length: 5 }, realStoreTouched: false });
  if (url === "/api/mode") return body({ source: "mock", realAvailable: false, realReason: "Live mode is not available in this app: no live audit source (from the server)." });
  if (url === "/mcp") return body({ jsonrpc: "2.0", id: 1, result: { tools: ["search_audit_activities", "get_audit_activity", "audit_summary"].map((name) => ({ name, description: "d. more" })) } });
  return body({ error: "nope" }, 404);
}
beforeEach(() => { calls.length = 0; sessionStorage.clear(); setJsonView("form"); globalThis.fetch = vi.fn(route); });
afterEach(() => vi.restoreAllMocks());

describe("App", () => {
  it("shows the DEMO badge and mode header on every tab, and no simulation banner (the Mock modal replaced it)", async () => {
    render(<App />);
    await screen.findByTestId("version");
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("DEMO");
    expect(screen.getByTestId("mode-header")).toHaveTextContent("mock");
    const nav = screen.getByRole("navigation", { name: "Views" });
    for (const name of ["Story", "Events", "Retention", "Tools", "Integrity", "Diagram"]) {
      await userEvent.click(within(nav).getByRole("link", { name }));
      expect(within(nav).getByRole("link", { name })).toHaveAttribute("aria-current", "page"); // shell navigation marks the current view
      expect(screen.queryByTestId("sim-banner")).toBeNull();
      expect(document.querySelector(".banner")).toBeNull();
      expect(screen.queryByRole("region", { name: "Simulation notice" })).toBeNull();
      expect(document.querySelector("main").textContent).not.toMatch(/SIMULATION, MOCK mode/);
    }
    expect(nav.closest("header.shell-bar")).not.toBeNull();
    expect(within(nav).getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page")).toHaveLength(1);
  });
  it("opens on a MOCK modal in one short line (synthetic, no tenant, retention UNVERIFIED); Got it closes it and a reload in the same session does not bring it back", async () => {
    sessionStorage.clear();
    const { unmount } = render(<App />);
    const modal = await screen.findByTestId("mode-modal");
    expect(modal).toHaveAttribute("data-mode", "mock");
    expect(modal).toHaveTextContent(/MOCK/);
    expect(modal).toHaveTextContent(/synthetic and seeded/);
    expect(modal).toHaveTextContent(/nothing leaves this machine/);
    expect(modal).not.toHaveTextContent(/gateway/i);
    expect(modal).toHaveTextContent(/mock-issued/);
    expect(modal).toHaveTextContent(/retention figure \(about 7 days\) is UNVERIFIED/);
    expect(modal.querySelectorAll("p")).toHaveLength(1);
    await userEvent.click(screen.getByTestId("mode-modal-ok"));
    expect(screen.queryByTestId("mode-modal")).toBeNull();
    unmount();
    render(<App />);
    await screen.findByTestId("version");
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });
  it("the modal comes back saying REAL when the server reports Real, even after MOCK was dismissed, and says the events stay synthetic", async () => {
    sessionStorage.clear();
    let source = "mock";
    globalThis.fetch = vi.fn((url, init) => {
      if (url === "/api/mode" && init?.method === "POST") { source = "real"; return Promise.resolve({ ok: true, status: 200, json: async () => ({ source: "real", realAvailable: true }) }); }
      if (url === "/api/info") return Promise.resolve({ ok: true, status: 200, json: async () => ({ mode: source, source, realAvailable: true, retentionDays: 7, events: 5, version: "0.1.0" }) });
      return route(url, init);
    });
    render(<App />);
    expect((await screen.findByTestId("mode-modal")).dataset.mode).toBe("mock");
    await userEvent.click(screen.getByTestId("mode-modal-ok"));
    expect(screen.queryByTestId("mode-modal")).toBeNull();
    await userEvent.click(screen.getByTestId("mode-real"));
    await waitFor(() => expect(screen.getByTestId("mode-modal").dataset.mode).toBe("real"));
    const modal = screen.getByTestId("mode-modal");
    expect(modal).toHaveTextContent(/REAL/);
    expect(modal).toHaveTextContent(/Real here only turns on the Privilege gateway check, which calls your live gateway/);
    expect(modal).toHaveTextContent(/audit events and tokens stay synthetic and seeded/);
    expect(modal).toHaveTextContent(/UNVERIFIED/);
  });
  it("a lab that answers Real on load shows no modal until /api/info answers, then REAL (never a wrong MOCK first)", async () => {
    sessionStorage.clear();
    let answer;
    const held = new Promise((r) => { answer = r; });
    globalThis.fetch = vi.fn((url, init) => (url === "/api/info"
      ? held.then(() => ({ ok: true, status: 200, json: async () => ({ mode: "real", source: "real", realAvailable: true, retentionDays: 7, events: 5, version: "0.1.0" }) }))
      : route(url, init)));
    render(<App />);
    await screen.findByRole("navigation", { name: "Views" });
    expect(screen.queryByTestId("mode-modal")).toBeNull();
    answer();
    await waitFor(() => expect(screen.getByTestId("mode-modal").dataset.mode).toBe("real"));
    expect(screen.getByTestId("mode-modal")).toHaveTextContent(/REAL/);
  });
  it("when /api/info fails there is no modal (the mode is not known, so nothing is claimed)", async () => {
    sessionStorage.clear();
    globalThis.fetch = vi.fn((url, init) => (url === "/api/info" ? Promise.reject(new Error("down")) : route(url, init)));
    render(<App />);
    await screen.findByRole("navigation", { name: "Views" });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });
  it("the modal remembers Got it under this lab's own key (aat-mode), not the shared default", async () => {
    sessionStorage.clear();
    render(<App />);
    await userEvent.click(await screen.findByTestId("mode-modal-ok"));
    expect(sessionStorage.getItem("aat-mode-seen-mock")).toBe("1");
    expect(sessionStorage.getItem("mode-modal-seen-mock")).toBeNull();
  });
  it("Escape closes the modal and focus starts on Got it", async () => {
    sessionStorage.clear();
    render(<App />);
    await screen.findByTestId("mode-modal");
    expect(document.activeElement).toBe(screen.getByTestId("mode-modal-ok"));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });
  it("one primary button per view: Run on Story and Retention, the view's own action elsewhere (Run is plain there)", async () => {
    render(<App />);
    await screen.findByTestId("version");
    const nav = screen.getByRole("navigation", { name: "Views" });
    const expected = { Story: "Run", Events: "Search", Retention: "Run", Tools: "Call tool", Integrity: "Verify chain", Diagram: "Simulate" };
    for (const [view, action] of Object.entries(expected)) {
      await userEvent.click(within(nav).getByRole("link", { name: view }));
      const btn = await screen.findByRole("button", { name: action });
      const primaries = document.querySelectorAll("button.primary");
      expect(primaries, view).toHaveLength(1);
      expect(primaries[0], view).toBe(btn);
      if (action !== "Run") expect(screen.getByRole("button", { name: "Run" }), view).not.toHaveClass("primary");
    }
  });
  it("sends a per-tab workspace id on every request", async () => {
    render(<App />);
    await screen.findByTestId("version");
    const ids = new Set(globalThis.fetch.mock.calls.map(([, init]) => init?.headers?.["X-Workspace-Id"]));
    expect(ids.size).toBe(1);
    expect([...ids][0]).toMatch(/^ws-[0-9a-f]{16}$|^default$/);
  });
  it("customer branding changes the heading", async () => {
    globalThis.fetch = vi.fn((url, init) => (url === "/api/info" ? Promise.resolve({ ok: true, status: 200, json: async () => ({ mode: "mock", retentionDays: 7, events: 1, version: "0.1.0", customer: { brand: { title: "Acme Audit" } } }) }) : route(url, init)));
    render(<App />);
    await screen.findByTestId("version");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Acme Audit");
  });
  it("has a Mock | Real toggle in the header on every tab; Real is disabled because this lab is mock only", async () => {
    render(<App />);
    await screen.findByTestId("version");
    const nav = screen.getByRole("navigation", { name: "Views" });
    for (const name of ["Story", "Events", "Retention", "Tools", "Integrity", "Diagram"]) {
      await userEvent.click(within(nav).getByRole("link", { name }));
      expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true");
    }
    expect(screen.getByTestId("live-note")).not.toBeVisible();
    // Rule 19: Real is disabled with the server's reason; switching is impossible and the page stays mock.
    const real = screen.getByTestId("mode-real");
    expect(real).toHaveAttribute("aria-disabled", "true");
    expect(real).toHaveAttribute("title", "Live mode is not available in this app: no live audit source (server answer).");
    expect(screen.getByTestId("mode-header")).toHaveTextContent("mock");
    expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "mock");
  });
  it("rule 19: a successful mode switch posts /api/mode and reloads the data", async () => {
    globalThis.fetch = vi.fn((url, init) => {
      if (url === "/api/mode" && init?.method === "POST") {
        expect(JSON.parse(init.body)).toEqual({ source: "real" });
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ source: "real", realAvailable: true }) });
      }
      if (url === "/api/info") return Promise.resolve({ ok: true, status: 200, json: async () => ({ mode: "real", source: "real", realAvailable: true, retentionDays: 7, events: 5, version: "0.1.0" }) });
      return route(url, init);
    });
    render(<App />);
    await screen.findByTestId("version");
    await userEvent.click(screen.getByTestId("mode-real"));
    await waitFor(() => expect(screen.getByTestId("mode-header")).toHaveTextContent("real"));
    // data reloaded after the switch (the select reflects the server's answer)
    expect(screen.getByTestId("mode-real")).toHaveAttribute("aria-pressed", "true");
  });
  it("rule 19: a refused switch shows the server's 409 reason and the page stays mock", async () => {
    globalThis.fetch = vi.fn((url, init) => (url === "/api/mode" && init?.method === "POST"
      ? Promise.resolve({ ok: false, status: 409, json: async () => ({ error: "real_not_available", source: "mock", realAvailable: false, realReason: "This lab is mock only.", message: "This lab is mock only." }) })
      : url === "/api/info"
        ? Promise.resolve({ ok: true, status: 200, json: async () => ({ mode: "mock", source: "mock", realAvailable: true, retentionDays: 7, events: 5, version: "0.1.0" }) })
        : route(url, init)));
    render(<App />);
    await screen.findByTestId("version");
    await userEvent.click(screen.getByTestId("mode-real"));
    await waitFor(() => expect(globalThis.fetch.mock.calls.some(([u, i]) => u === "/api/mode" && i?.method === "POST")).toBe(true));
    expect(screen.getByTestId("mode-header")).toHaveTextContent("mock");
    expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "mock");
  });
  it("still keeps Real unavailable when the server cannot be asked", async () => {
    globalThis.fetch = vi.fn((url, init) => (url === "/api/info" ? Promise.reject(new Error("down")) : route(url, init)));
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("mode-seg")).toBeInTheDocument());
    expect(screen.getByTestId("mode-real")).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByTestId("mode-modal")).toBeNull(); // the mode is not known, so no MOCK is claimed
  });
  it("keeps the mode header in presenter mode", async () => {
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "Present" }));
    expect(screen.getByTestId("app")).toHaveClass("app--presenter");
    expect(screen.getByTestId("mode-header")).toBeVisible();
    await userEvent.click(screen.getByTestId("presenter"));
    expect(screen.getByTestId("app")).not.toHaveClass("app--presenter");
  });
  it("P toggles presenter mode and Escape leaves it; the mode header stays; modifier keys, held keys and typing are ignored", async () => {
    sessionStorage.setItem("aat-mode-seen-mock", "1"); // the open modal would swallow every key
    render(<App />);
    await screen.findByTestId("version");
    const app = screen.getByTestId("app");
    await userEvent.keyboard("p");
    expect(app).toHaveClass("app--presenter");
    expect(screen.getByTestId("mode-header")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    expect(app).not.toHaveClass("app--presenter");
    await userEvent.keyboard("P");
    expect(app).toHaveClass("app--presenter");
    await userEvent.keyboard("P");
    expect(app).not.toHaveClass("app--presenter");
    for (const mod of ["Control", "Meta", "Alt"]) {
      await userEvent.keyboard(`{${mod}>}p{/${mod}}`);
      expect(app).not.toHaveClass("app--presenter");
    }
    fireEvent.keyDown(window, { key: "p", repeat: true });
    expect(app).not.toHaveClass("app--presenter");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Views" })).getByRole("link", { name: "Events" }));
    const field = await screen.findByLabelText("Tool");
    // One key at a time: "pP" in one go would toggle twice and end off even without the typing guard.
    await userEvent.type(field, "p");
    expect(app).not.toHaveClass("app--presenter");
    await userEvent.type(field, "P");
    expect(app).not.toHaveClass("app--presenter");
    expect(field).toHaveValue("pP");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(app).not.toHaveClass("app--presenter");
  });
  it("Run uses aria-disabled while it works, so keyboard focus stays on the button", async () => {
    let release;
    globalThis.fetch = vi.fn((url, init) => (url.endsWith("/run") ? new Promise((r) => { release = () => r(route(url, init)); }) : route(url, init)));
    render(<App />);
    await screen.findByRole("option", { name: "Normal purchase" });
    const run = screen.getByRole("button", { name: "Run" });
    expect(run).not.toHaveAttribute("aria-disabled");
    run.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(run).toHaveAttribute("aria-disabled", "true"));
    expect(run).not.toBeDisabled();
    expect(document.activeElement).toBe(run);
    await userEvent.keyboard("{Enter}");
    expect(globalThis.fetch.mock.calls.filter(([u]) => u.endsWith("/run")).length).toBe(1);
    release();
    await screen.findByTestId("sentence");
    expect(run).not.toHaveAttribute("aria-disabled");
    expect(document.activeElement).toBe(run);
  });
  it("Run runs the scenario, queries the audit tool by trace id, then joins", async () => {
    render(<App />);
    await screen.findByRole("option", { name: "Normal purchase" });
    await userEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByTestId("sentence");
    const seq = calls.map(([m, u]) => `${m} ${u.split("?")[0]}`);
    expect(seq).toContain("POST /api/scenarios/normal-purchase/run");
    expect(calls.some(([, u]) => u.startsWith("/api/events?") && u.includes(`traceId=${"a".repeat(32)}`))).toBe(true);
    expect(calls.some(([, u]) => u.startsWith(`/api/join?traceId=`))).toBe(true);
    expect(screen.getByTestId("run-status")).toHaveTextContent(/2 events joined/);
  });
  it("sends no credentials and no custom auth header on any request", async () => {
    render(<App />);
    await screen.findByRole("option", { name: "Normal purchase" });
    await userEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByTestId("sentence");
    for (const [, init] of globalThis.fetch.mock.calls) {
      expect(init.credentials).toBe("same-origin");
      expect(Object.keys(init.headers).map((h) => h.toLowerCase())).not.toContain("authorization");
    }
  });
  it("search: sends only the filters set, and shows the server's clamp note", async () => {
    render(<App />);
    await userEvent.click(within(screen.getByRole("navigation", { name: "Views" })).getByRole("link", { name: "Events" }));
    await screen.findByText("an event");
    fireEvent.change(screen.getByLabelText("Tool"), { target: { value: "issue_refund" } });
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(calls.some(([, u]) => u.startsWith("/api/events?") && u.includes("tool=issue_refund"))).toBe(true));
    const q = calls.filter(([, u]) => u.startsWith("/api/events?")).pop()[1];
    expect(q).not.toContain("source="); // empty filters are not sent
  });
  it("opens the raw viewer from a result row", async () => {
    render(<App />);
    await userEvent.click(within(screen.getByRole("navigation", { name: "Views" })).getByRole("link", { name: "Events" }));
    await userEvent.click(await screen.findByRole("button", { name: /Open raw event ev-1/ }));
    expect(await screen.findByTestId("raw-event")).toBeInTheDocument();
  });
  it("retention tab shows the naive zero next to the clamped answer", async () => {
    render(<App />);
    await userEvent.click(within(screen.getByRole("navigation", { name: "Views" })).getByRole("link", { name: "Retention" }));
    expect(await screen.findByTestId("naive")).toHaveTextContent("0 events");
    expect(screen.getByTestId("tool-answer")).toHaveTextContent("clamped to 7 days");
    expect(screen.getByRole("heading", { name: /Retention window/ })).toHaveTextContent("UNVERIFIED");
  });
  it("tools tab lists exactly what the endpoint advertises and states the read-only lesson", async () => {
    render(<App />);
    await userEvent.click(within(screen.getByRole("navigation", { name: "Views" })).getByRole("link", { name: "Tools" }));
    expect(await screen.findByText("3 tools advertised")).toBeInTheDocument();
    expect(screen.getByTestId("readonly-lesson")).toHaveTextContent(/exposes exactly what is implemented/);
  });
  it("tools tab shows the JSON-RPC request and response through the shared JsonPane", async () => {
    render(<App />);
    await userEvent.click(within(screen.getByRole("navigation", { name: "Views" })).getByRole("link", { name: "Tools" }));
    await screen.findByText("3 tools advertised");
    await userEvent.click(screen.getByRole("button", { name: "Call tool" }));
    const result = await screen.findByTestId("rpc-result");
    expect(within(result).getByTestId("rpc-request")).toHaveTextContent("tools/call");
    expect(within(result).getByTestId("rpc-response")).toBeInTheDocument();
    await userEvent.click(within(result).getAllByRole("button", { name: "JSON" })[0]);
    expect(within(result).getByTestId("rpc-request").tagName).toBe("PRE");
    expect(within(result).getByTestId("rpc-request").textContent).toContain('"jsonrpc": "2.0"');
  });
  it("integrity tab shows the tamper change through the shared JsonPane", async () => {
    render(<App />);
    await userEvent.click(within(screen.getByRole("navigation", { name: "Views" })).getByRole("link", { name: "Integrity" }));
    await userEvent.click(screen.getByRole("button", { name: "Tamper with a copy" }));
    const change = await screen.findByTestId("tamper-change");
    expect(change).toHaveTextContent("agent-forged");
    await userEvent.click(within(screen.getByTestId("tamper-out")).getByRole("button", { name: "JSON" }));
    expect(screen.getByTestId("tamper-change").tagName).toBe("PRE");
    expect(screen.getByTestId("tamper-change").textContent).toBe(JSON.stringify({ seq: 3, field: "event.actor", from: "agent-a", to: "agent-forged" }, null, 2));
  });
  it("header Reset posts a reset and clears the story", async () => {
    render(<App />);
    await screen.findByRole("option", { name: "Normal purchase" });
    await userEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByTestId("sentence");
    await userEvent.click(screen.getByRole("button", { name: "Reset" }));
    await waitFor(() => expect(screen.queryByTestId("sentence")).toBeNull());
    expect(calls).toContainEqual(["POST", "/api/reset"]);
  });
});
