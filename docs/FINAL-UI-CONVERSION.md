# Final UI conversion: agent-audit-trail-LAB

Date: 2026-12-05
Standard: `docs/specs/2026-11-29-final-ui-standard.md` @ `da1b968c1eb3b4824cc2a685fb261a6a5669a052`
PR: PENDING
Classification: agent run none (tester/tool with no agent) · business story yes · Story custom yes · take no
State at the end: REPAIRED CANDIDATE — repaired-tree verification complete; exact committed-head independent re-review, draft PR and CI PENDING

- [x] Palette and shared packages: re-vendored the selected immutable shared snapshot; TopMenu carries only the approved #913 accessible-label corrections. Checksums regenerated. `PrivilegeCheck.jsx` is intentionally unchanged (owner review below).
- [x] Header: shared TopMenu, neutral Mock | Real segmented control, Present, one View menu, phone sheet with views/Cast/Shelf/tools. Workspace-aware ShelfLink preserved; no later shelf integration introduced.
- [x] Mode modal: shared pinned ModeModal; existing honest Mock/Real lines retained. Mock-only server behavior unchanged.
- [x] Agent run: N/A — no agent, chat or shared EvidenceColumn; the scenario runner remains the lab's existing tool/runner UI.
- [x] Story: existing custom Story component and diagram walkthrough retained. No video take and no shared story package exists to re-vendor.
- [x] Ping names: no new product labels or tenant/Privilege objects introduced; existing lab-owned text retained.
- [x] Airline default: AirGuard Airlines remains the default; retail/banking/healthcare remain selectable. Existing airline tests retained.
- [x] Take and e2e: no take. E2E selectors migrated to `mode-seg`, `mode-mock`, `mode-real`, View-menu controls and the phone sheet.
- [x] Documentation: README and CLAUDE.md describe the new header; content-pack and shelf entry require no product or port change.
- [x] Tests, CSS, pins, UI patterns and UI standard: server 170/170, web 108/108 (11 files), scripts 45/45; failing-first header regression captured in `evidence/header-red.txt`; production build, doctor, content-pack, CSS, strict pinned UI standard, pins, actionlint, gitleaks, attribution and diff whitespace pass. Strict UI patterns: seven page entries enforced, all seven pass with no enforced drift.
- [x] Browser: production isolated Mock (`HOME` isolated, `STANDALONE_ENV=/nonexistent/none`, free ports) reports `source: mock`. Full `npm run e2e` passes: all six scenarios including two hops, evidence/timeline/sequence, tools, raw JSON, integrity, diagram drag/simulate/Reset, presenter, keyboard/focus, light/dark, S/M/L text, phone/compact Menu, unconfigured Shelf, no external requests/errors/dialogs. `e2e:shell` passes at 1600/1280/1200/1100/901/900/899/768/601/600/375 and largest standard text size. Screenshots inspected in both themes. Edge suite passes 41 checks with selected Cast, empty/long-name states and Reset. Configured Shelf passes expected link and workspace header at compact/phone. Axe passes 24 cells (six views × two themes × 1600/375 × reduced motion), zero violations and zero browser errors.
- [ ] Independent review: PENDING — exact committed-head/full-diff review required before draft PR completion.

## Independent-review repairs

The first independent review of `2bbbdac` returned one P1, five P2 and four P3 findings. All ten were repaired before publication: direct workspace-aware Shelf; all six tabs plus Mode/Present/Help/View/Shelf directly visible from 900px with no higher-width fallback; regenerated and covered CSS checksums; workspace Back/Verified + Cast Menu-only overflow checks; app-owned Escape/focus handling (View first, Menu second) and navigation closure; visually-hidden accessible DEMO/mode evidence; duplicate-ID removal; computed ≥13px Small text; immutable local/CI stylesheet canonical; unused `Json.jsx` removed. Menu stays available at every width because supplemental Talk track/version/Reset and compact Verified/Back/Cast/navigation controls otherwise have no other home; this does not replace any directly visible desktop control. Production probes exercise 900/901/600 and the header's viewport/container boundary.

The exact-head review of `5160d40` returned one P1, eight P2 and three P3 findings. Its actionable findings prompted a reduced CSS cascade: direct navigation/Shelf from 900px, direct Mode/Present/Help/View from 600px, compact controls below 600px, and supplemental Menu at every width. Menu dismissal is now app-owned at document capture (View first), compact navigation restores Menu focus, long branding ellipsizes, and lab text scales with the selected size/presenter mode while retaining a 13px Small floor. The production probe covers 899/900 and 600/601 boundaries, outside-header Escape, compact navigation focus, a 60-character brand, computed Small/presenter text, and configured Verified/Back/Shelf workflows. CI now runs `e2e:shell` as well as `e2e`. Fresh repaired-tree tests and browser runs completed before this repair was committed; exact committed-head re-review is pending.

## Advisories and recognized checker limitations

- Canonical advisories retained without editing shared source: `VerifyMark.css` uses T5 label sizes (including below 13px), `ReleaseNotes.jsx` is a canonical hand-rolled dialog rather than the advisory FloatingDialog recommendation, and `.shell-bar` carries the canonical accent gradient. Selected navigation uses the canonical `color-mix` token treatment. The pre-existing lab PrivilegeCheck heading-level advisory is also retained; `PrivilegeCheck.jsx` is the one documented carried-code exception below. The lab-owned timeline S1 compact label exception is narrowly retained and tested in light/dark.
- Shared `#913` TopMenu accessible labels (`A−, smaller text`, `A+, larger text`) are the only canonical-code delta; all other carried shared files compare byte-for-byte with snapshot `da1b968c1eb3b4824cc2a685fb261a6a5669a052`. Generated package pin manifests are regenerated locally, not compared to differently shaped source-tree manifests. Shared stylesheet verification is pinned to this immutable snapshot locally and in CI (including its missing historical-version manifest), not mutable `main`; shared PRs #865, #868, #874 and #887 are excluded.
- Conformance reports two static findings that do not describe missing app controls: its route regex does not recognize the existing `api.route('/mode').post(...)`, and this Mock-only audit-tool lab has no Privilege-gateway operation requiring an unused `GatewayTrace`. Production and unit tests exercise the actual shared Mock/Real control and server 409 refusal. No unused component/route is added to satisfy a scanner. The two existing k8s/`MODE` advisory warnings are unchanged; this repo intentionally contains no k8s manifests or hosted mode.
- No live tenant, demo Shelf or external service was contacted. Shelf was verified in a separate isolated configured-Mock server; no Shelf link is fabricated without `SHELF_URL`.

Process: Tier 2; spec `docs/specs/2026-12-05-final-ui-conversion.md`; failing-first header regression evidence; local Node 26 fallback because the MacBook Air is unreachable. Branch `final-ui/convert`, never merge without the owner's instruction. PR #38 (`feat/shared-role-before-after`) is untouched; its overlapping shared-role work needs a rebase/merge review after this header conversion.

Parked: none.

Blocked: `web/src/privilege-check/PrivilegeCheck.jsx` is a real lab adaptation that supplies `X-Workspace-Id`, credentials, and focus-safe busy behavior, so it does not match the canonical component byte for byte. The conversion deliberately preserves it rather than erase working workspace isolation. Owner/reviewer: confirm whether this adaptation should be promoted to the canonical component and re-vendored, or remain a documented lab-owned exception. Its canonical CSS is re-vendored and matches the selected snapshot.

Expected red: none intended. The canonical stylesheet URL in local checking and CI is pinned to `da1b968c1eb3b4824cc2a685fb261a6a5669a052`, not mutable shared `main`.
