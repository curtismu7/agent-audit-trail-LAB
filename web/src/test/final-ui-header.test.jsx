import React from "react";
import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App.jsx";
import { diagramFixture } from "./fixtures.js";

const response = (body, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  sessionStorage.setItem("aat-mode-seen-mock", "1");
  globalThis.fetch = vi.fn((url) => {
    if (url === "/api/health") return response({ state: "ready" });
    if (url === "/api/info") return response({ mode: "mock", source: "mock", realAvailable: false, realReason: "Mock only.", vertical: "airlines", verticals: ["airlines", "retail", "banking", "healthcare"], retentionDays: 7, events: 0, version: "0.1.0" });
    if (url === "/api/scenarios") return response({ scenarios: [] });
    if (url.startsWith("/api/diagram")) return response({ diagram: diagramFixture() });
    if (url === "/api/shelf") return response({ shelfUrl: "https://shelf.example" });
    return response({}, 404);
  });
});

describe("final UI shell", () => {
  it("keeps the desktop navigation outside TopMenu and repeats it in the phone sheet slot", async () => {
    render(<App />);
    await screen.findByTestId("version");
    const header = document.querySelector("header.shell-bar");
    expect(header.querySelector(":scope > nav.shell-bar__nav")).not.toBeNull();
    expect(header.querySelector(".top-menu__row > nav.shell-bar__nav")).not.toBeNull();
    expect(header.querySelector(".top-menu__row > .shelf-link")).not.toBeNull();
    expect(screen.getByTestId("top-menu").parentElement).toBe(header);
    expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("mode-real")).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByTestId("mode-select")).toBeNull();
  });

  it("dismisses compact Menu on Escape without stealing an open View surface", async () => {
    render(<App />);
    const menu = await screen.findByTestId("menu-button");
    await userEvent.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(screen.getByTestId("view-menu"));
    const pop = screen.getByTestId("view-pop");
    fireEvent.keyDown(pop, { key: "Escape" });
    expect(screen.queryByTestId("view-pop")).toBeNull();
    expect(menu).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(screen.getByTestId("presenter"));
    fireEvent.keyDown(screen.getByTestId("menu-sheet"), { key: "Escape" });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByTestId("app")).toHaveClass("app--presenter");
    expect(menu).toHaveFocus();
  });

  it("dismisses Menu from body focus and does not retain View's Escape guard", async () => {
    render(<App />);
    const menu = await screen.findByTestId("menu-button");
    await userEvent.click(screen.getByTestId("view-menu"));
    fireEvent.keyDown(screen.getByTestId("view-pop"), { key: "Escape" });
    await userEvent.click(document.body);
    await userEvent.keyboard("p");
    expect(screen.getByTestId("app")).toHaveClass("app--presenter");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByTestId("app")).not.toHaveClass("app--presenter");
    await userEvent.click(menu);
    await userEvent.click(document.body);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    expect(menu).toHaveFocus();
  });

  it("returns focus to Menu after compact navigation closes the sheet", async () => {
    render(<App />);
    const menu = await screen.findByTestId("menu-button");
    await userEvent.click(menu);
    await userEvent.click(within(screen.getByTestId("menu-sheet")).getByRole("link", { name: "Events", exact: true }));
    expect(menu).toHaveAttribute("aria-expanded", "false");
    expect(menu).toHaveFocus();
    expect(within(screen.getByRole("navigation", { name: "Views" })).getByRole("link", { name: "Events" })).toHaveAttribute("aria-current", "page");
  });

  it("puts theme and text size in one View menu with accessible stepper names", async () => {
    render(<App />);
    await userEvent.click(await screen.findByTestId("view-menu"));
    const view = screen.getByTestId("view-pop");
    expect(within(view).getByRole("group", { name: "Theme" })).toBeInTheDocument();
    expect(within(view).getByTestId("view-font-stepper")).toBeInTheDocument();
    expect(within(view).getByRole("button", { name: "A−, smaller text" })).toBeInTheDocument();
    expect(within(view).getByRole("button", { name: "A+, larger text" })).toBeInTheDocument();
    await userEvent.click(within(view).getByTestId("view-theme-dark"));
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    await userEvent.click(within(view).getByRole("button", { name: "A+, larger text" }));
    expect(document.documentElement.style.getPropertyValue("--fs")).toBe("18px");
    expect(screen.queryByTestId("theme-select")).toBeNull();
    expect(screen.queryByTestId("font-select")).toBeNull();
  });
});
