# E19 gate — Embedded guide and manufacturing safety

Status: **PASS.** In-app onboarding and reference material are part of the product, not a separate manual.

## What shipped

- **Guide panel** opened by `Guide` in the viewport toolbar or `?`. It reuses one structured content source (`src/app/helpContent.ts`) with seven sections: Quick Start, Recipes, Tools & editing, Import & export, Manufacturing, Troubleshooting, Shortcuts.
- **Five-minute quick start**: named sketch → draw → edit/refine → wire diameter → Make strand → replayable export → physical validation. Step navigation keeps the flow sequential; examples are never auto-run.
- **Recipes**: hoop, starburst, rounded pendant, ring, cuff, weave, mirrored pair, SVG import, cleanup and mirroring. Recipes expose only commands accepted by the real command-line parser.
- **Search**: one query searches guide titles, bodies, command examples and shortcut descriptions; matching entries retain their section labels.
- **Safe example loading**: `Load example` fills the command line and focuses it, but never dispatches a command. The user must review and press Run. This keeps example discovery independent from document mutation.
- **Context entry points**: the empty canvas shows **“New here? Open the 5-minute guide”**; `?` opens Shortcuts; Esc closes.
- **Manufacturing caution is explicit**: the guide repeats that exports are not proof of formability; physical evidence and an accepted test remain mandatory before ManufacturingValidated.

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 36 passed (36)  Tests 205 passed (205)   (was 35/199; +1 file, +6 tests)
npm run build      -> ✓ built in 43.90s
```

New tests: `tests/e19-guide.test.tsx` (6 — unique ids/section coverage, every advertised command parses against `parseCommandLine`, guided next/back flow, search result filtering, Close behaviour, command-load callback not dispatch, empty-canvas guide button does not mutate the document).

Browser verification on the running production build: `Guide` opens the panel; screenshot confirms the five-minute walkthrough; **Next** advances to step 2; **Load example** fills the command line with `circle 0 0 9` without dispatching; the command line was restored empty afterward; **zero console errors**. Non-mutating checks only — the live document was not edited.

## Not included

- Interactive construction of geometry inside the guide (load-and-press-Run is deliberate; the app never silently mutates a project).
- Embedded video or PDF manuals.
- Separate per-OS documentation; this panel is the canonical in-app path.
