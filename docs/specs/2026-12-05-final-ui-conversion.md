# Final UI conversion spec

**Status:** agreed for implementation   **Owner:** curtismu7

## Goal
Convert Agent Audit Trail LAB's visual shell to the final UI standard while preserving its synthetic audit runs, six views, diagram walkthrough, evidence, AirGuard Airlines default, and Mock-only safety. This is a Tier 2 visual/shell conversion, not a feature rewrite.

## Acceptance criteria
1. Every stale vendored package file is byte-identical to AI-DEMO-Standalone commit `da1b968c1eb3b4824cc2a685fb261a6a5669a052`; the only permitted delta is merged shared PR #913's TopMenu accessible-label correction, verified byte-for-byte. Package pin commands regenerate every pin and the carried-checksum tests pass.
2. The header uses shared TopMenu: at least 900px it is one row no taller than 64px, with tabs, an honest Mock control, Present, Help and one View menu; below 600px the phone Menu sheet contains navigation and tools. Shelf remains available and `GET /api/shelf` answers successfully.
3. Bare `mode-select`, `theme-select`, `font-select` and `font-stepper` selectors are absent from lab tests/e2e; theme and text size work only through TopMenu's View controls. The shared mode modal opens once, closes with Got it and Escape, and its Mock lines remain accurate.
4. Lab CSS uses tokens only, selection is neutral with an accent underline, red is reserved for the primary action/deny, no side stripe exceeds 1px, and no text is below 13px. Existing run, reset, filter, join, raw-event, integrity, tool-call, and diagram stepper behavior is unchanged.
5. `npm test`, `npm run build`, doctor, content-pack, CSS/pin/UI-pattern/UI-standard/shelf checks, gitleaks, attribution check, actionlint and `git diff --check` pass, with pre-existing failures recorded rather than silently fixed.
6. Production Chromium evidence against an isolated Mock server covers desktop/compact/phone, light/dark, keyboard/focus, empty and long-name states; screenshots are inspected. `/api/info` reports `source: mock` before any run.
7. An independent reviewer receives the committed head and full diff. P0–P3 findings receive failing-first fixes and re-review. A draft PR (never merged) carries this record, the conversion document, evidence and fresh green CI.

## Unhappy paths
- API unavailable: retain the current error notice and no fabricated data.
- Empty initial audit state: no crash or clipped empty view.
- Very long scenario/event text: wraps without horizontal page overflow.
- Refused Real switch: the shared control is disabled with the existing honest reason, and a direct POST /api/mode request for Real is refused with 409 while the server stays Mock; no Real path is introduced.
- Repeated Run/Reset: no duplicate transition or lost diagram position reset.
- Keyboard modal/menu operation: focus remains usable and Escape closes only the active surface.
- Largest standard text size (18px) and compact resize: header and dialogs do not overlap or clip controls. There is no separate 200% text-size mode to claim.

## Out of scope
PR #38 and its branch; other labs, shared source and the meta repository; Real/tenant calls; new audit tools or product behavior; shared agent-run/Story-mode adoption absent from this lab; deployment, Docker rebuild, submodule pin changes; merging.

## Protected / must not break
Mock-only server and mode refusal, zero credentials/network, all three read-only audit tools, HMAC chain and correlation evidence, six current tabs and tab-selection behavior, AirGuard Airlines default plus older cast packs, diagram data/Reset/drag/stepper, raw evidence and secret redaction, presenter/talk-track/help flows, existing e2e.

## Verification plan
Record origin/main baseline first. Add failing regression tests before lab-owned fixes. Run the complete local gate on local Node 26 because the MacBook Air is unavailable and local load is high. Start only an isolated Mock production server with isolated HOME and `STANDALONE_ENV=/nonexistent/none`; inspect its info before Playwright screenshots and flows. Publish a draft PR only after independent review and named CI checks are green on its exact head.

## In-flight coordination
Open PR #38 touches `web/src/App.jsx`, `web/src/app.css`, server sources and docs. This conversion branches independently from origin/main and does not alter that PR. Whichever PR lands second must rebase and resolve the overlap, especially the TopMenu/nav migration and CSS cleanup.
