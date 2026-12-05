# Shared-role before/after spec

**Status:** draft  **Owner:** curtismu7

## Goal

Add one Mock-only **Agent identity** control to the scenario picker. The default retains a distinct identity per agent; **One shared role** re-seeds and reruns the current scenario so the audience sees what attribution loses when several agents share one principal.

## Acceptance criteria

1. A missing `identity` preserves the current seed, six scenarios/tabs and three read-only tools; existing tests stay unedited. `POST /api/reset` accepts optional `{ vertical, identity }`, where identity is exactly `own` or `shared`; null, unknown, and 10 KB string values return 400 `{error,message}` without changing the store. An oversized body with no valid identity field retains the existing 413 behavior; reset accepts bodies up to 11 KB so a specified 10 KB identity can be validated.
2. `sharedRole.js` changes agent fields in raw gateway, policy, HITL, kill-switch, token, and agent-client IdP records before normalization. All become `shared-agent-role` / `Shared agent role`; humans, application clients, timestamps, traces, sessions and other correlation data do not change. All four cast packs carry the shared principal.
3. Shared seeded data has one non-`(none)` summary actor, no `agent-passenger-chat` airline results, and two identical principals in the two-hop delegation chain. Scenario reruns use the selected setting.
4. The Story who panel gets a negative cast-derived fact: `Which agent? Not answerable: N agents share the identity shared-agent-role in these events`. A comparison presents `Distinct agents in the audit window: own identity N, one shared role 1`, both computed. N is the distinct selected-cast agent set (five in each supplied pack), per the handoff's cast-not-transformed-events rule.
5. The two-button control sits beside Cast, exposes `aria-pressed`, uses neutral selected styling (never red), states the supplied AWS/Ping before/after source wording, and resets/reruns like Cast. Exactly one primary button remains per view; generated talk-track/content-pack files are synchronized (10 steps become 11).
6. Orphans stay orphaned and shared-identity candidates are explicitly not joined. Tampering a shared-role copy remains detectable; a second identical reset reproduces the first event set and a subsequent `own` reset matches a fresh default reset.

## Unhappy paths

- Missing, null, unknown and oversized identity values; unknown body fields; non-loopback/foreign writes stay covered by existing guards.
- Broad token-act walks preserve cycle detection; application client ids are not rewritten unless IdP explicitly names an agent.
- Reset or scenario-run failures show the existing structured error state and do not claim a successful switch.

## Out of scope

Real mode and outbound calls, scenarios/tabs/tools, UI-standard conversion, new dependencies, vendored-component edits, and any real account/role ARN.

## Protected / must not break

Default events/timeline lengths, correlation and inference semantics, hash-chain integrity, mock-only guards, six tabs, three read-only tools, and the existing one-primary test.

## BLOCKED questions and working decisions

- The handoff gives only a 10-to-11 talk-track count change for its nearby one-primary reference. Keep that existing test unchanged; optionally pin the new talk-track count separately.
- “Same window” must be computed from the cast, not shared-transformed events. Use the five distinct agents from the selected cast and expose that comparison on all Story responses for a consistent before/after card.

## Verification plan

Locally on Node 26, one heavy command at a time (no Air): new focused regression tests plus unedited baseline suites; `npm run build`; `npm run e2e` with screenshots outside the repo; shared CSS/drift/UI checks and conformance. Independently review the actual diff. Verify `two-hop-delegation` at 1600px and 375px in light/dark for both settings through the browser, with no horizontal page overflow, no console errors and no outbound requests. Open a draft PR only; owner decides any deployment or merge.
