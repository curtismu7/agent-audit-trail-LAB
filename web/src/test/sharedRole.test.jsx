import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App.jsx";
import WhoPanel from "../components/WhoPanel.jsx";
import { diagramFixture, joinFixture } from "./fixtures.js";

const HELP = "Before/after illustration. AWS describes this as the problem its IAM agent and workload identity (preview, 2026-12) solves; Ping gives each agent its own identity (Agent Registry keys, Federated Identity). Events are synthetic.";
const SOURCE = "Source: AWS What's New, 2026-12, “AWS IAM announces support for agent and workload identity (preview)”.";
const noRun = () => joinFixture();
let identity = "own";
const requests = [];
const body = (o, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => o });

beforeEach(() => {
  identity = "own";
  requests.length = 0;
  sessionStorage.setItem("aat-mode-seen-mock", "1");
  globalThis.fetch = vi.fn((url, init = {}) => {
    requests.push([init.method || "GET", url, init.body ? JSON.parse(init.body) : undefined]);
    if (url === "/api/health") return body({ state: "ready" });
    if (url === "/api/info") return body({ mode: "mock", source: "mock", identity, identityComparison: { ownAgents: 5, sharedAgents: 1 }, vertical: "airlines", verticals: ["airlines"], realAvailable: false, realReason: "Mock only", retentionDays: 7, events: 52, version: "0.1.0" });
    if (url === "/api/scenarios") return body({ scenarios: [{ id: "two-hop-delegation", title: "Two-hop delegation chain", story: "Synthetic chain", lesson: "Attribution" }] });
    if (url === "/api/scenarios/two-hop-delegation/run") return body({ traceId: "a".repeat(32), focusEventId: "ev-1", eventIds: ["ev-1"] });
    if (url.startsWith("/api/join")) {
      if (globalThis.identityJoinFailure) return body({ error: "not_found", message: "synthetic join failure" }, 404);
      return body(noRun());
    }
    if (url === "/api/chain/verify") return body({ ok: true });
    if (url.startsWith("/api/events?")) return body({ count: 7, clamped: false, events: [] });
    if (url === "/api/reset") { identity = JSON.parse(init.body).identity ?? "own"; return body({ ok: true, identity, vertical: "airlines" }); }
    if (url.startsWith("/api/diagram")) return body({ diagram: diagramFixture() });
    return body({}, 404);
  });
});
afterEach(() => { delete globalThis.identityJoinFailure; vi.restoreAllMocks(); });

describe("agent identity control", () => {
  it("switching identity resets with both settings and reruns the current scenario; switching back does the same", async () => {
    render(<App />);
    await screen.findByDisplayValue("Two-hop delegation chain");
    await userEvent.click(screen.getByRole("button", { name: "One shared role" }));
    await waitFor(() => expect(requests.filter(([, url]) => url.endsWith("/run"))).toHaveLength(1));
    expect(requests).toContainEqual(["POST", "/api/reset", { vertical: "airlines", identity: "shared" }]);
    expect(await screen.findByRole("button", { name: "One shared role" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Own identity per agent" }));
    await waitFor(() => expect(requests.filter(([, url]) => url.endsWith("/run"))).toHaveLength(2));
    expect(requests).toContainEqual(["POST", "/api/reset", { vertical: "airlines", identity: "own" }]);
    expect(screen.getByRole("button", { name: "Own identity per agent" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(requests.filter(([, url]) => url.startsWith("/api/events?"))).toHaveLength(2));
    expect(document.querySelector('[data-testid="app"]')).toBeInTheDocument();
  });

  it("uses the complete Run pipeline, including the audit-tool query, when identity changes", async () => {
    render(<App />);
    await screen.findByDisplayValue("Two-hop delegation chain");
    await userEvent.click(screen.getByRole("button", { name: "Run", exact: true }));
    await screen.findByTestId("identity-comparison");
    await userEvent.click(screen.getByRole("link", { name: "Diagram" }));
    await userEvent.click(screen.getByRole("button", { name: "One shared role" }));
    await screen.findByText('Reran "Two-hop delegation chain" with one shared role.');
    await waitFor(() => expect(requests.filter(([, url]) => url.startsWith("/api/events?"))).toHaveLength(2));
    expect(requests.filter(([, url]) => url.endsWith("/run"))).toHaveLength(2);
    expect(document.querySelectorAll('.fbox__count').length).toBeGreaterThan(0);
  });

  it("does not claim a successful rerun when the join fails", async () => {
    render(<App />);
    await screen.findByDisplayValue("Two-hop delegation chain");
    globalThis.identityJoinFailure = true;
    await userEvent.click(screen.getByRole("button", { name: "One shared role" }));
    expect(await screen.findByText(/Join failed: synthetic join failure/)).toBeInTheDocument();
    expect(screen.getByTestId("run-status")).not.toHaveTextContent(/Reran/);
    expect(screen.getByRole("alert")).toHaveTextContent(/Join failed: synthetic join failure/);
  });

  it("states the before/after provenance and defaults to own identity with neutral aria-pressed options", async () => {
    render(<App />);
    await screen.findByDisplayValue("Two-hop delegation chain");
    expect(screen.getByRole("button", { name: "Own identity per agent" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "One shared role" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "One shared role" })).not.toHaveClass("primary");
    const control = screen.getByRole("group", { name: "Agent identity" });
    expect(control).toHaveAccessibleDescription(new RegExp(HELP.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    expect(document.querySelector(".identity-control")).toHaveTextContent(SOURCE);
    expect(document.querySelector(".identity-control")).toHaveTextContent("AWS What's New, 2026-12");
    expect(document.querySelector(".identity-control")).toHaveTextContent("AWS IAM announces support for agent and workload identity (preview)");
  });
});

describe("identity comparison and lost attribution", () => {
  it("renders the computed comparison in the Story tab with the default identity too", async () => {
    render(<WhoPanel join={noRun()} onOpen={() => {}} />);
    expect(screen.getByTestId("identity-comparison")).toHaveTextContent("Distinct agents in the audit window: own identity 7, one shared role 1");
  });

  it("renders the exact shared-role negative fact without inventing event evidence", () => {
    const join = joinFixture({ facts: [{ text: "Which agent? Not answerable: 7 agents share the identity shared-agent-role in these events", evidence: [], negative: true }], identityComparison: { text: "Distinct agents in the audit window: own identity 7, one shared role 1" } });
    render(<WhoPanel join={join} onOpen={() => {}} />);
    expect(screen.getByText("Which agent? Not answerable: 7 agents share the identity shared-agent-role in these events")).toBeInTheDocument();
    expect(screen.getByTestId("identity-comparison")).toHaveTextContent("own identity 7, one shared role 1");
  });
});
