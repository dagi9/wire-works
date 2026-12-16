# PM adjudication — Tracker 3 scope/partition audit (HOLD narrowed)

Date: 2026-12-15. Source: `.kilo/plans/tracker-c-scope-check.md`. Binding plan:
`.kilo/plans/pm-approved-plan.md`. Checklist: `.kilo/plans/pm-integration-checklist.md`.

The HOLD is narrowed to actionable items. **No rollback of inherited work. No scope change.**
The round continues.

## R1 — Partition: 7 of 8 flagged files are inherited baseline, not this round

`src/ai/agent.ts`, `src/ai/tools.ts`, `src/app/GroupPanel.tsx`, `src/app/helpContent.ts`,
`src/app/shapeOutline.ts`, `src/app/BenchWorkspace.tsx`, `clear-caches.bat` were already
modified/untracked in the working tree **before this round began** (the in-flight full-GUI and
embedded-sketch plans). The partition binds work performed **this round**, so these are **not**
partition violations. The one genuine new-file case, `src/app/ComponentInspector.tsx` (numeric
draft/commit), is **assigned to Builder 1** as functional inspector ownership — Builder 2 has no
claim. The round's scope cap applies to NEW work; inherited work is the accepted baseline of the
two pre-existing plans and is not rolled back. `clear-caches.bat` is pre-existing untracked debris:
Builder 1 must **not** delete it (not ours to destroy), but must exclude it from any commit or
packaging proposal and report it as pre-existing debris.

## R2 — A5 (new amendment): additive command vocabulary accepted

`project.updateSettings` (`src/document/commands.ts:87-106`) and `relation.update` (`:148-154`)
are **accepted as a bounded additive extension**.

Rationale: O2 requires editing existing relation values and the model had only add/remove; O3
requires one action = one command and Project Settings emitted two commands. Both are required by
the approved objectives, so they are not scope creep.

Conditions: the log envelope `{seq,command}`, `PROJECT_SCHEMA` version, storage keys, IPC channels,
app identity and file compatibility are **unchanged**; old projects load and old logs replay; no
other persisted surface changes; both command types are documented in the gate doc with replay
evidence. A5 closes the schema-drift trigger **for these two types only** — no further command or
schema additions this round.

## R3 — M0/M2 PASS criteria narrowed

A1/A4/A5 replay and round-trip evidence is an **M4 criterion**, not an M0 blocker.

- **M0 PASS** = typecheck green on the CURRENT tree + bounded suite green (0 failed, no stall) +
  build green + brand assets reproducible with `build/` **absent** (F1 proof) + Tracker 1's
  independent non-concurrent re-run.
- **M2 PASS** = `docs/m2-visual-foundation-gate.md` + typecheck green + Tracker 1's independent
  re-run.

## R4 — Determinism trigger narrowed

The unbounded `npm test` stall during e29 collection is a pre-existing suite property, not a
regression. The **gate** is the bounded invocation
`npx vitest run --maxWorkers=2 --testTimeout=5000` (76/76 files, 1000/1000 tests, 344.71 s, twice).
Tracker 1 uses the bounded run and records it; the stall is noted in the gate doc as known rather
than re-litigated each round.

## R5 — Integrated-tree scope trigger downgraded to "acceptance pending"

The embedded-sketch geometry (`src/geometry/sketchWarp.ts`,
`src/features/weave/engine/geometry/{smartShapeWeave.ts,path3d.ts}`, `src/app/shapeOutline.ts`) and
the Bench manufacturing workflows are the pre-existing in-flight plans this round builds on. No NEW
work may extend them this round. Builder 1 adds A1/A4/A5 replay, round-trip, owned-sketch-deletion
and legacy-load evidence (B1-M4-01) before M4.

## F6 — Immediate blocker (Builder 1)

`src/app/dialogs/ProjectDialogs.tsx(74,26): error TS2304: Cannot find name 'Command'` — the current
tree does **not** typecheck. Fix the import, then confirm `npm run typecheck` is clean. **No gate can
PASS while typecheck is red.**

## F7 — Answer the open patch requests (Builder 1)

Builder 2 has implemented the assistant-overlay containment CSS + focus trap; it needs the overlay
mounted inside `.workspace` in `App.tsx` (Builder 1's file). Builder 1 must answer that request and
any `ProjectDialogs.tsx` request. Open requests are normal coordination, not a pause trigger — but
an unanswered request blocks M3 integration.

## R6 — Pause-trigger status after this ruling

| trigger | status |
|---|---|
| 1 test determinism | narrowed — the bounded run is the gate |
| 2 contract/schema drift | closed by A5 (for `project.updateSettings` + `relation.update`) |
| 3 scope-cap breach (integrated tree) | downgraded to acceptance pending |
| 4 hot-file/process conflict | open only until F6 and F7 are done |
| 5 release-evidence failure | not triggered (no M4 release claim) |

## Order of work

Builder 1: F6 typecheck -> F1 (brand script with `build/` absent) -> finish B1-M1-01..05 +
`docs/m1-functional-core-gate.md` -> F7 (answer patch requests) -> A1/A4/A5 replay evidence.
Builder 2: F4 (`docs/m2-visual-foundation-gate.md`) -> M3 items.
Tracker 2: M1 diff review (read-only).
Tracker 1: independent bounded gate run for M0 + M2 **after** Builder 1 reports typecheck green
(no concurrent test runs).
