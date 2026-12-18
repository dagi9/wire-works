# PM plan — Weave from the drawing (round M5)

Status: APPROVED by PM (Lead PM role), 2026-12-17.
Owners: Builder 1 (engine/document/canvas), Builder 2 (surface). Verification: Tracker 1, Researcher 1.

## 1. Problem (maker's words)

"Select part of my drawing and turn it into weave — that will create a weave based on the shape of
what was being drawn." Today it is messy: the Weave panel's *Woven shape → the curves you drew*
produces **eight stacked boundary hoops bound by six wires** (a perimeter bundle), the 2D canvas
shows only the outline plus station dots, the preview does not match what is created, and the
Guide's *Convert to Woven Object* takes a different path with different validation.

Research evidence: `.kilo/research/weave-pipeline-map.md`, `.kilo/research/weave-maker-experience.md`,
`.kilo/evidence/weave-repro/` (10 screenshots), driver `scripts/ui-smoke/weave-repro.cjs`.

## 2. Objective (one sentence)

Selecting a closed shape in a drawing and asking for a weave must produce **one clean woven
object whose base wires fill the shape**, built by **one canonical path** whose **preview equals
the created object**.

## 3. Product ruling (PM decision — no further user question needed)

1. **Two explicit ways to weave a shape**, one default:
   - `fill` (DEFAULT, recommended): base wires run across the shape's interior and are bound by a
     weaving wire, so the woven object *occupies the drawn shape* (the classic woven-wire picture).
   - `outline` (legacy, explicit): the current construction — base wires nested/hooped along the
     contour and bound by a weaving wire. Kept, named, and made honest; no longer the default.
2. **One canonical path.** `weave.convert` (closed-contour validation + canonicalisation +
   embedded editable master sketch) is the path for every conversion of *drawn curves*.
   `weave.generate` with `technique: 'shape'` (primitive outlines: circle/rect/polygon/star) uses the
   **same solver and the same defaults**, so both entry points agree.
3. **Preview parity.** The panel preview uses the same layout, pattern, spacing and solver as
   creation. No hidden seed for shape weaves; no forced `plain` pattern.
4. **One default pattern for shape weaves:** `twill2` (same as the panel default and the Guide path).
5. **Legacy compatibility:** a saved recipe without the new field keeps today's behaviour
   (`outline`). New creations set the field explicitly to `fill`.
6. **No physical-verification claims.** The woven object is geometry; bench/clearance diagnostics
   stay advisory (no "manufacturing validated" claims from this round).

## 4. Contract (binding for both Builders)

### 4.1 Recipe parameter (Builder 1)

`src/features/weave/engine/recipe.ts` — add ONE optional field to `WeaveRecipeParams`:

```ts
/** Shape weave: 'fill' = base wires fill the shape interior; 'outline' = base wires nest along the contour. */
layout?: 'fill' | 'outline';
```

- Absent ⇒ legacy behaviour (`outline`). Optional + defaulted = A1/A4-compatible.
- `nestStepMm` is reused as the base-wire spacing in fill mode (doc comment updated:
  "distance between neighbouring base wires — across the stack in outline mode, across the shape in
  fill mode"). No new spacing field.
- AMENDMENT A7 (this round, additive only): the optional `layout` recipe field + the optional
  `layout` command field below. No other schema/persistence change.

### 4.2 Commands (Builder 1)

- `weave.convert` (src/document/commands.ts:479-502): add optional `layout?: 'fill' | 'outline'`.
  Default when absent: `'fill'` (this is the canonical new path; legacy projects store recipes,
  not commands, so replay of saved projects is unaffected).
- `weave.generate` (technique `'shape'`): add optional `layout?: 'fill' | 'outline'`, default `'fill'`.
- Both shape paths must build the recipe with `shapeSemanticsVersion: 2` and solve through the
  **v2 smart provider** (`resolveWeaveProvider({ version: 2, technique: 'shape', weaveId })`), so the
  panel path and the Guide path produce the same geometry for the same outline.
- `weave.convert` keeps all existing validation (single closed contour, no relations, no attached
  strands, embedded master sketch). No new command types.

### 4.3 Engine (Builder 1)

New behaviour lives in the shape solver used by the v2 provider
(`src/features/weave/engine/geometry/shapeWeave.ts`, `smartShapeWeave.ts` — Builder 1 decides the
exact placement, tests decide the behaviour).

**Fill mode geometry** (deterministic, no randomness):

- Fill axis = the shape's principal axis = the longer bounding-box dimension of the canonical
  outline (tie ⇒ X axis). Base wires run **along** that axis; they are distributed along the
  **shorter** axis. The weaving wire runs along the **shorter** axis, one pass per base wire.
- Spacing `d` = `nestStepMm ?? max(baseWireMm + clearanceMm, 2)` mm. **D2 (gate ruling): the
  spacing is exactly `d`** — base wires sit exactly `d` apart and the group is centred in the shape
  (offset = `(extent - (count-1)*d)/2` from the low end); no "evenly spread" approximation.
- Base-wire count = `floor((shortExtent - baseWireMm) / d) + 1`; weaving-wire pass count =
  `floor((longExtent - weaveWireMm) / d) + 1`. **D2b (gate ruling): the count must ALSO respect the
  half-diameter inset** — with exact spacing `d` and the group centred, the outermost centre line
  must not sit on the outline, so no wire's surface pokes outside the drawn shape. The counts are
  **derived from geometry** (warpCount/weftCount/endCount/pickCount are ignored in fill mode but stay
  in the payload for compatibility). Report the derived counts in the object's diagnostics/info so
  the maker sees them (a 40×30 mm rectangle with 1.2 mm wires at d = 2 mm yields 15 base wires ×
  20 passes).
- The panel shows these derived counts (from the preview object) instead of the ignored count inputs
  in fill mode.
- Every wire is trimmed to the canonical outline and inset by half its own diameter
  (`baseWireMm/2`, `weaveWireMm/2`) so no wire pokes outside the drawn shape. **F1 (audit ruling):**
  the clearance is enforced per point, not only at the ends — every centreline point must be at least
  the wire's radius from the boundary (diagonal and arc outlines included); segments are trimmed
  inward from both ends until the clearance holds.
- Interlacement: every base-wire × weaving-wire intersection produces a crossing record with the
  correct `warpOver` flag for the chosen pattern (`plain` / `twill2`), reusing the existing matrix
  machinery.
- Shape too small for a fill (< 2 base wires) ⇒ an **error** diagnostic, no strands (the conversion
  is rejected with a readable message, not a broken object).
- Concave outline where a base wire or weaving pass would split into more than one interior
  interval ⇒ **F2 (audit ruling): error diagnostic, no strands** — the conversion is rejected with a
  maker-readable message ("This shape cannot be filled with straight base wires yet — use Wrap the
  outline") instead of yielding a half-woven or mis-indexed piece. The crossing matrix stays indexed
  by the original grid indices. Notch-following base wires are deferred to a follow-up round.
- **F3 (audit ruling): performance.** Per-wire sampling is capped and the per-sample full-polygon
  scan is avoided; a large outline (≥ 200 sampled points, ~40 base wires, ~40 passes) must solve
  well inside the bounded-suite budget, with a regression test.
- Outline mode keeps today's geometry exactly.

### 4.4 Shared factory + preview parity (Builder 1 → Builder 2)

Builder 1 exports a single factory used by BOTH creation and preview:

```ts
// src/features/weave/engine/shapeWeaveFactory.ts
export function buildShapeWeave(
  params: WeaveRecipeParams,
  options: { name: string; weaveId: ObjectId; pattern?: PatternId }
): WeaveObject;
```

It builds the recipe, resolves the v2 shape provider and returns the woven object. `weave.convert`,
the shape branch of `weave.generate`, and the panel preview all call it.
**D1 (gate ruling):** the requested pattern is always honoured (`plain` and `twill2` both work);
`pattern` defaults to `'twill2'` only when the caller omits it. The pattern must be recorded on the
woven object's source. A hard-coded twill2 inside the factory is a defect, not a default.

### 4.5 2D canvas (Builder 1)

`src/app/SketchView.tsx` weave layer (lines ~1126-1188):

- Draw the **weaving-wire strands** of a shape weave (currently only drawn when
  `crossings.length === 0`), so a filled weave is visible in 2D.
- Draw the base wires (already drawn) and, in fill mode, the shape outline from
  `weave.recipe.params.outline` as a thin dashed boundary so the maker still sees the drawn edge.
- Keep station dots for outline mode; do not draw them for fill mode.
- Add stable hooks for tests: `data-testid="weave-fill-base"`, `data-testid="weave-fill-weft"`.
- Use the semantic tokens (`--color-selection`, `--color-surface`, …), no hard-coded colours in the
  new code (the existing amber `#e8b04b` / cyan `#35c4dc` may stay for legacy paths).

### 4.6 Surface (Builder 2)

`src/app/panels/weavePanel.tsx` only (+ its own tests):

- New control in the *Woven shape* creation form: **"Fill the shape (recommended)"** vs
  **"Wrap the outline"**, mapped to `layout`. `data-testid="weave-layout-fill"` /
  `"weave-layout-outline"`.
- Selection source ("the curves you drew") dispatches `weave.convert` with
  `{ projectId, sourceSketchId, curveIds, name: 'Woven shape', warpCount, weftCount,
  wireDiameterMm, pattern, baseWireMm, weaveWireMm, bendFactor, clearanceMm, tailMm, layout, at }`.
  `sourceSketchId` comes from `useAppStore((s) => s.activeSketchId)`; `curveIds` from the selected
  curves of that sketch (Builder 2 must verify the curves belong to the active sketch and show an
  inline error otherwise).
- Primitive sources (circle/rect/polygon/star) keep dispatching `weave.generate` with
  `technique: 'shape'` + `layout` + the same defaults.
- Preview: build the shape preview through `buildShapeWeave` (4.4) with exactly the parameters that
  creation uses — same layout, same pattern (`twill2` default), same outline, same spacing. Remove
  the forced `plain` pattern and the random-seed path for shape technique. **D1 (gate ruling): the
  panel's selected pattern is passed into creation AND preview; it is never overridden.**
- **D3 (gate ruling):** in fill mode the *Base wires* and *Stations* count inputs are hidden (the
  counts are derived from the shape) and the panel shows the derived counts taken from the preview
  object ("16 base wires × 21 passes"), so the maker sees what will be made.
- Inline creation errors: when `dispatchCommand` returns `false`, show the store status message in
  an inline error box (`data-testid="weave-create-error"`) — e.g. "The selection is not one closed
  contour".
- Copy: the form explains the outcome in maker language ("The shape you drew becomes a woven
  piece. Base wires fill the shape; a weaving wire binds them.").
- `src/app/Viewport3D.tsx`: verify the filled weave reads well in 3D (base wires, weaving wire,
  over/under). Only change it if the current renderer cannot show the new strands.

### 4.7 Protected contracts (unchanged)

appId `com.dagi9.wireworks`; productName/shortcutName `koko wire works`; artifactName pattern;
index.html title; brand PNG/ICO; Guide heading; assistant dialog semantics/labels; splash markup;
workspace classes; command envelope `{seq,command}`; `PROJECT_SCHEMA`; storage keys; IPC.
No new command types. One command per maker action (one edit = one undo).

## 5. File ownership (no overlap)

| Owner | Files |
| --- | --- |
| Builder 1 | `src/features/weave/**`, `src/document/commands.ts`, `src/geometry/**`, `src/app/SketchView.tsx`, `src/app/actionPresentation.ts`, `src/app/commandLine.ts`, engine/document tests (`tests/koko-weave-engine*.test.ts`, existing engine/spec tests) |
| Builder 2 | `src/app/panels/weavePanel.tsx`, `src/app/Viewport3D.tsx`, `src/app/styles/**` (only if needed), UI tests (`tests/koko-weave-ui.test.tsx`, `tests/weave-v4-ui.test.tsx`, `tests/weave-v5-shape-ui.test.tsx`) |

Cross-owner need ⇒ board PATCH REQUEST (ASK), never an edit.

## 6. Acceptance criteria (the round is done when all hold)

1. `npm run typecheck` clean; `npm run build` clean.
2. Bounded suite green: `npx vitest run --maxWorkers=2 --testTimeout=5000` — one suite at a time, never
   concurrently with another run.
3. Engine tests (new): a 40×30 mm rectangle converted with `layout: 'fill'` yields derived base-wire
   and pass counts from the spacing rule, all strand points inside the outline (inset respected),
   one crossing per base-wire × pass with the pattern's `warpOver` flags, no stations.
4. Legacy tests: a recipe without `layout` still renders/behaves as today (`outline`); existing
   saved-project fixtures load unchanged; `weave.convert` validation errors unchanged.
5. Panel tests (new): the layout control dispatches the right payload; the preview is built from
   `buildShapeWeave` with the same parameters as creation; a rejected conversion shows
   `weave-create-error`.
6. Real-app evidence: extend `scripts/ui-smoke/weave-repro.cjs` to drive the new flow in the built
   Electron app and capture screenshots of the filled weave in 2D and 3D
   (`.kilo/evidence/weave-fill/`). The weave must visibly fill the drawn shape — no stacked hoops.
7. Tracker 1 independent gate run (bounded suite + typecheck + build + the journey) green, with the
   exact commands and counts recorded in `.kilo/plans/tracker-1-weave-shape-gate.md`.
8. Researcher 1 independent audit of the screenshots + code against §4, with findings in
   `.kilo/plans/researcher-1-weave-shape-audit.md`.
9. Commit (user-authorised) only after 1–8.

## 7. Rate-limit / process rules

- Max 2 concurrent agents; 60–90 s between dispatch calls; one test suite at a time.
- Builders run only focused tests for their own files; the full bounded suite is Tracker 1's job.
- No unbounded `npm test`. No Electron GUI on the audit host — the CDP driver is the only path.
- No git commits by builders; the PM commits after the gate passes.

## 8. Out of scope this round

Weft paths that re-enter a concave outline (v1 trims to the longest segment), lighting/material
changes, a primitive-shape library, the deferred `--accent` → `--color-selection` token item in
`weavePanel.tsx:244,875` (keep, unless the file is already open for that exact line), and any
release/packaging change.
