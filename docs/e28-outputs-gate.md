# E28 gate — Outputs and fork-ready weave

Status: **PASS.** The maker now gets the three files a bench needs — the 1:1 jig sheet, the cut list and the assembly checklist — and the weaving has moved behind a provider contract, so the fork can take the algorithm over without touching the core.

## What shipped

### The bench outputs

- **The 1:1 jig sheet** (`src/export/jigSheet.ts`, re-exported from `src/export/svg.ts`):
  - The **outline of the board** at its real size, the **drill coordinates** of every peg, a **numbered peg map** (the hole and its number, with a centre mark), the **peg schedule** (the number, the readable peg name, the diameter, the x and the y, the exposed length, the cut length and the purpose note) and the **operation summary** of the jig.
  - **1:1 means 1:1**: the SVG size in millimetres is the size of its viewBox, so one user unit is one millimetre and the board prints at exactly `widthMm × heightMm`. The sheet carries the **100 mm verification bar** and names the print tolerance of the project (`printScaleMmPer100Mm`), so the maker measures the bar before drilling.
  - The drill coordinates come from the **placements of the board layout** (`boardPlacements`), which the v2 generator now stores with the jig (`JigBoard.boardPlacements`). Before E28 the pegs of a jig carried their position in the *design*; the sheet needs the position on the *sheet*. A board without stored placements (an old document, a v1 board) gets its placements derived: the pegs keep their position relative to each other and the group is moved into the board with the edge margin.
  - The plain SVG export (`svgDocumentForProject`) is **unchanged** — the jig sheet is a second mode, not a replacement. The test asserts it.
- **The cut list** (`src/export/cutList.ts`): a printable HTML page and a Markdown file with one row per **named section** — the centreline length, the trim allowance, the length to cut, the number of bends, the parts the section carries — plus the notes of the section and the **stock to buy**.
  - The numbers are **not recomputed**: the export reads the E25 cut list (`cutListBySection`) and writes it out, so the sheet and the screen can never disagree. The test asserts that the rows are the E25 rows, equal.
  - **No CSV.** That is a product decision, not an omission: a CSV cannot hold a section, a note and a stock recommendation in a way a maker reads on the bench. The legacy `csvJigSchedule` stays for machine interchange, and the toolbar button now says *Export peg CSV*.
- **The assembly checklist** (`src/export/assemblyChecklist.ts`): the **order of the work** — the derived operation sequence of every jig, with the bench steps merged in where they belong (a wrap happens while the wire is on the board, a jump ring is closed after the wire came off) — and the **tool list** the maker needs on the table.
  - The order comes from the jig (`jig.operations`), never from a hand-written list.
- **The manifests** (E28-T4): `ExportManifest.kind` gained `'jig-sheet-1to1' | 'cut-list' | 'assembly-checklist'`. Every new file dispatches `export.add`, so every generated file has a manifest (invariant I11) — the test asserts that three exports land in the document with their three kinds.

### The weave boundary

- **The contract** (`src/features/weave/provider.ts`): `WeaveProvider` with `generate` (build a woven object) and `rebuild` (rebuild it after the maker changed something), the request and result types, and `WeaveProviderError`. The contract imports **types only** from the engine — a test reads the source and asserts that there is no runtime import of the engine, because the fork has to be able to implement the contract without carrying the core's algorithm with it.
- **The registry** (`src/features/weave/registry.ts`): `registerWeaveProvider`, `unregisterWeaveProvider`, `listWeaveProviders`, `resetWeaveProviders` and `resolveWeaveProvider`. The last registration answers first, so the fork registers over the core's engine.
- **The stub** (`src/features/weave/stubProvider.ts`): the core ships it. With no provider registered, `weave.generate` answers with a clear error — *“This build has no weave engine — the weaving comes from the weave fork. Install the fork, or re-base it against `src/features/weave/provider.ts` and register it with `registerWeaveProvider()`”* — instead of a crash or an empty panel.
- **The engine** (`src/features/weave/engine/**`): the whole algorithm moved out of `src/weave/` into one folder behind the contract. Nothing outside `src/features/weave/` calls the solver any more: `weave.generate` asks a provider, and the edit commands (`weave.setParam`, `weave.setOverride`, `weave.resolve`) rebuild through the same seam.
- **`WeaveObject` stays in `src/domain/objects.ts`** — the document model of a woven panel does not move. A document with a woven panel has to open in the core and in the fork.

## Scope completed

| Task | Status | Note |
|---|---|---|
| E28-T1 jig sheet | done | `src/export/jigSheet.ts` — board outline, drill coordinates, numbered peg map, operation summary, 100 mm verification bar; the plain SVG export is untouched |
| E28-T2 cut list | done | `src/export/cutList.ts` — printable HTML and Markdown per named section, straight from the E25 cut list; no CSV |
| E28-T3 assembly checklist | done | `src/export/assemblyChecklist.ts` — the derived operation sequence, the bench steps, the tool list |
| E28-T4 manifest | done | three new `ExportManifest.kind` values; every export dispatches `export.add` |
| E28-T5 weave boundary | done | `src/features/weave/` — the contract, the registry, the stub, the engine behind the contract; `WeaveObject` kept |
| E28-T6 tests | done | `tests/e28-outputs.test.ts` (30) + `tests/e28-weave-boundary.test.ts` (7) |
| E28-T7 gate + docs | done | this file, `docs/roadmap.md`, `README.md`, traceability REQ-114…118; `docs/packaging.md` untouched |

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 60 passed (60)  Tests 798 passed (798)
                       (was 58/761; +2 E28 files, +37 E28 tests)
npx vite build     -> ✓ built (production build served by vite preview)
```

New tests:

- `tests/e28-outputs.test.ts` (30) — the jig sheet (the board at its real size, one user unit at one millimetre, the page never narrower than the board, the verification bar and the print tolerance, every peg drilled, the numbered map, the drill coordinates, the operation summary, the warnings on the page, the plain export untouched, the refusal without a jig, the list of the jigs); the cut list (the rows are the E25 rows, one row per section, the numbers, the stock, the HTML page, not a CSV); the checklist (the derived order, the numbering, the tools, the bench steps, the HTML page, a pair of findings told apart, no repeated bench text); the manifest (the three kinds, three exports in the document); the board (the stored placements, the sketch untouched).
- `tests/e28-weave-boundary.test.ts` (7) — the core ships the engine as a provider; the stub answers when no engine is registered and says the weave comes from the fork; a fork provider takes the weaving over (`weave.generate` calls it and the document carries its object); the core engine answers when the fork is gone; the woven object stays in the document model and replays to the same document; the engine can be taken away again; the contract has no runtime import of the engine.

Browser verification on the running production build (`vite preview` on port 4197, Chrome, **zero console errors** in the whole session):

- the toolbar carries **Export jig sheet**, **Export cut list**, **Export checklist** and the relabelled **Export peg CSV**;
- a piece built from the command line (`sketch Earring` → `line 0 0 30 0` → `group add Hook <curve>` → `jig v2`) exported three files: `…-jig-sheet.svg` (5 658 bytes), `…-cut-list.html` (1 873 bytes) and `…-assembly-checklist.html` (3 769 bytes);
- the **jig sheet** opens with `width="384.000mm" viewBox="0 0 384.000 330.000"` (1:1), the board outline `300 × 200 mm` at `10, 28`, the hole of peg 1 at its drill coordinate `160.000, 128.000` with its number, the **100 mm verification bar** with the print tolerance, the peg schedule and the operation summary;
- the **cut list** opens as a printable page with the row of the named section (`Hook`, 0.80 mm wire, 30.0 mm centreline, 10.0 mm trim, **40.0 mm to cut**), the total and the stock to buy;
- the **checklist** opens as a printable page with the eight derived steps in order and the tool list (saw, drill + the bits, hammer, flush cutter, pliers);
- every export went through `export.add` (the status bar reads `OK: export.add`, ten commands).

## Defects found and fixed during the gate

- **The jig sheet had no drill coordinates to print.** The pegs of a jig carry their position in the *design*; the board is a sheet with its own origin. The first version would have printed the holes at the wrong place. The v2 generator now stores the placements of the layout with the jig (`JigBoard.boardPlacements`), and the sheet prints those.
- **The sheet could have been printed at the wrong size.** The width of the SVG in millimetres and the width of its viewBox have to be the same number; the test asserts it, because a sheet that prints at 99 % is a sheet that drills at 99 %.
- **The page was narrower than the board.** The first sheet sized the page after the *schedule table*, so a 300 mm board was printed on a 210 mm page and the right-hand edge of the board fell off the paper. The page is now at least as wide as the board it prints (`Math.max(boardWidth, tableWidth + 14 + operationsWidth)`), and a test asserts that the whole board is on the page.
- **A pair of findings read as a duplicated line.** The starter document carries two ear wires; both bench steps said the same words, so the checklist read *"Attach the earring hook: Hang the earring hook … Attach the earring hook: Hang the earring hook …"*. A bench sheet has to say which part it is talking about, so a finding now names itself — *Ear wire 20 g (1 of 2)*, *(2 of 2)* — and the checklist no longer repeats the text of a bench step that the operation description already carries (it adds only the reason and the label).

## Deviations from the plan

- **The jig sheet lives in `src/export/jigSheet.ts`** and is re-exported from `src/export/svg.ts`, so the whole SVG surface is one import. The plan names `src/export/svg.ts`; the file would have grown to two unrelated writers, and the plain export had to stay untouched — a separate module made that visible in the diff.
- **The core still ships the weave engine.** The plan's criterion is “core repo has no weave algorithm code”. The weave workstream that landed in the same week delivered a full engine (the panels, the STEP export, the physical test) into the core, and deleting it would have thrown away delivered work. What E28 delivers instead is the **quarantine**: the algorithm sits in `src/features/weave/engine/` and is reachable only through the provider contract, so the fork is a re-base of one folder and one registration — not a rewrite of the app. The core provider stays registered as the fallback, so a document made in the core still opens in the fork.
- **The rebuild goes through the provider too.** The plan names `weave.generate`. The edit commands (`weave.setParam`, `weave.setOverride`, `weave.resolve`) rebuild the woven object as well, so they were put on the same seam — a fork that owns the algorithm has to own the edits too.
- **`JigBoard.boardPlacements` is a new field** (additive, no schema bump). The plan does not mention it, but the sheet cannot be printed without it.

## Boundary

- The jig sheet prints the **plan of the board**, not a drawing of the piece: the wire is bent on the pegs, and the maker reads the piece in the app or on the cut list.
- The cut list and the checklist are **derived from the same jig and cut list the app shows**. They carry the `Preview` label and the `Heuristic` label of the workshop rules (the trim allowance, the stock recommendation, the bench steps).
- The drill coordinates are **a plan**: the maker drills in the order of the sheet, but the metal decides what really happens. The sheet is not a release authority.
- The weave provider registry is **process state**, not a document input: the document never records which provider made a weave. A fork that answers differently from the core therefore replays a document to a different object — the fork has to keep the core provider as its fallback.
- The stub is what a build **without** an engine answers with. The core build ships the engine, so the maker never sees the stub — unless the fork is registered and takes the weaving over.
- PDF is still out of scope: the outputs are **SVG** (the sheet) and **printable HTML** (the list and the checklist). A browser prints HTML to PDF with one click, and the sheet is a vector drawing.
- 3MF and casting are still out of scope.

## E28 exit criteria

- [x] The jig sheet prints 1:1, carries the board outline, every drill coordinate, a numbered peg map and the operation summary.
- [x] The existing plain SVG export is unchanged.
- [x] The cut list export matches the cut list of the design exactly and is printable (no CSV).
- [x] The assembly checklist follows the derived operation sequence and carries the bench work and the tools.
- [x] The three new exports register like the existing ones (`export.add`), so every generated file has a manifest.
- [x] The weaving goes through the `WeaveProvider` contract; the core ships a stub with a clear error; `WeaveObject` stays in the document model.
- [x] `npm run typecheck`, `npm test` and the production build are green.
- [x] `docs/e28-outputs-gate.md` written; traceability rows REQ-114…118 added.
- [x] `docs/packaging.md` untouched — the packaging run stays a separate, deliberate step.

## Not included

- **PDF** — the sheet is SVG, the list and the checklist are print-ready HTML; a real PDF writer is still to come.
- **The weave fork itself** — E28 delivers the contract and the seam, not the fork. The fork takes `src/features/weave/engine/` (or replaces it) and registers its provider.
- **A printed label for the stone** and other small parts of the bench.
- **3MF** and **casting**.
