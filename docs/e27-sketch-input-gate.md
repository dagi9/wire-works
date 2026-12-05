# E27 gate — Sketch-first input

Status: **PASS.** The maker can now start from a picture and a gesture: a reference image is placed under the sketch at a known scale, a freehand gesture is stabilised and fitted into smooth Bézier curves, and a silhouette is traced into an editable component outline. Every one of those is a command, so the whole entry path replays exactly.

## What shipped

- **The underlay** (`src/domain/objects.ts`): `UnderlayRecord` on the sketch — the picture as a data URL, the scale (`mmPerPx`), the opacity, the lock flag, and (as optional fields) where the top-left corner of the picture sits and its natural pixel size. The scale is the point: the maker measures the piece off the picture, and the drawing and the photo agree. `validateUnderlay` refuses a picture without a URL, a scale of zero, an opacity outside 0…1 and a size that is not a number — the invalid value is rejected, never clamped.
  - The command `sketch.setUnderlay` places it and takes it away again (`underlay: null`). It is a command (invariant I1), so the picture is document data: it survives a save, a reload and a replay.
  - The picture is stored **inside** the document, not beside it. That is the price of "it survives a reload"; a maker who drops a 12 MB photo into a project pays for it in the JSON file. The record is the maker's choice to keep.
- **The stabiliser** (`src/app/stroke/stabilizer.ts`): exponential + predictive smoothing, the pair drawing programs use.
  - The smoothed position is an exponential moving average of the raw samples; it lags behind the hand by exactly `(1 − α) / α` samples for a steady stroke.
  - The prediction adds the trend back, so a **steady hand is tracked exactly** and only the tremor is left to average out. The velocity is read over at least two samples of the *smoothed* path — a one-sample difference would carry the tremor straight back into the prediction.
  - The guarantee the rest of the app leans on: **the smoothed point never sits further than `toleranceMm` (1 mm by default) from the raw sample it came from.** The first and the last sample are exact — the stroke starts and ends where the hand did.
  - `maxStrokeDeviationMm` and `totalDirectionChangeRad` measure the two halves of that promise (stay close, get smoother); both are unit-tested.
- **The stroke → geometry fit** (`src/app/stroke/fitSpline.ts`): the trail is resampled at a fixed spacing (4 mm by default), and a **centripetal** Catmull–Rom spline (α = 0.5) is fitted through those anchors.
  - The spline passes **exactly** through the anchors, so the curve stays where the hand was.
  - Centripetal, not uniform: the uniform parameterisation overshoots and loops when two anchors are close together — which a freehand trail does all the time. (The E26 gate found the same trap in the spiral: a spline fitted through sample points cuts the corners and reports bends the wire never makes.)
  - The result is a chain of cubics: the end of every segment is the start of the next, and the whole chain is ordinary editable curve data — anchors and handles work on it as they do on a pen curve.
- **The trace** (`src/app/trace/contour.ts`): a silhouette becomes an editable outline.
  - **Threshold** — points closer together than the noise floor are dropped.
  - **Douglas–Peucker** — the contour is reduced to the corners that matter, with a tolerance the maker can see and change (0.3 mm by default). A closed ring has no ends, so it is cut at its two extreme points and each half is simplified on its own.
  - The surviving points become the line segments of a **closed loop** — editable curve data, not a frozen bitmap shape.
  - A bitmap goes through the same pipeline: the image is binarised (dark = object), and the boundary of the object is followed along the **crack** between the object and the background — the corner lattice of the pixels. That gives a closed polygon without the staircase of the cell centres, one loop per blob; the longest loop is the silhouette.
  - The command `component.trace` does the tracing, so the same command always produces the same outline. Its source is either a drawn curve (`{kind:'curve'}`) or contour points (`{kind:'points'}` — what a bitmap silhouette is reduced to). The reducer is the only place that touches the outline, so the trace is replayable and the command line can reach it.
- **The UI**:
  - The canvas toolbar carries the **Underlay** controls: the picture, its scale in mm/px, its opacity, its size on the canvas in millimetres, the lock and the remove.
  - The **Freehand** tool (F) draws a gesture; the trail is stabilised and fitted on release and arrives in **one** command — one undo step.
  - The **component inspector** carries the trace entry point: choose the drawn shape, set the tolerance, *Trace the drawn shape* — or *Trace the reference picture*, which takes the silhouette out of the underlay.

## Scope completed

| Task | Status | Note |
|---|---|---|
| E27-T1 underlay | done | `UnderlayRecord` on the sketch, `sketch.setUnderlay`, the toolbar controls |
| E27-T2 stabiliser | done | `src/app/stroke/stabilizer.ts` — exponential + predictive, with the tolerance guarantee |
| E27-T3 stroke → geometry | done | `src/app/stroke/fitSpline.ts` — centripetal Catmull–Rom; the Freehand tool |
| E27-T4 trace to outline | done | `src/app/trace/contour.ts` — threshold, Douglas–Peucker, the crack-boundary silhouette; `component.trace` |
| E27-T5 UI | done | the underlay controls in the canvas toolbar, the trace entry point in the component inspector |
| E27-T6 tests | done | `tests/e27-stroke.test.ts` (51) + `tests/e27-sketch-input-ui.test.tsx` (9) |
| E27-T7 gate + docs | done | this file, `docs/roadmap.md`, `README.md`, traceability REQ-110…113 |

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 56 passed (56)  Tests 730 passed (730)
                       (was 54/671; +2 E27 files, +59 E27 tests)
npx vite build     -> ✓ built in 1m 24s (production build served by vite preview)
```

New tests:

- `tests/e27-stroke.test.ts` (51) — the stabiliser (empty, single point, the exact ends, the tolerance, the jitter removal, the exact tracking of a steady hand, the dropped points, the non-finite points, the determinism, the defaults); the spline fit (nothing from one point, the connected chain, the straight line stays straight, the anchors are hit, the resampling, the control points, the determinism); the contour trace (the threshold, the simplification, the closed contour, the closed outline, the refusal of a too-small silhouette, the sampling of a cubic, the binarising, the silhouette, the loops, the outline of a picture, the placement of a silhouette on the canvas); the commands (the underlay placed and removed, the refused scale/opacity/picture, the size on the canvas; the stroke added in one command, the refusals, the deterministic ids; the trace of a curve and of points, the refusals, the editable curve data); the **replay equality** of the whole E27 path; and the command line (`underlay`, `underlay remove`, `stroke`, `trace … curve`, `trace … points` and the refusals).
- `tests/e27-sketch-input-ui.test.tsx` (9) — the canvas (the picture under the sketch, the known scale, no picture without an underlay, the gesture becomes one command, the live trail) and the component inspector (the trace entry point, the trace of the selected curve, the picture trace).

Browser verification on the running production build (`vite preview`, Chrome, zero console errors):

- the **Freehand** tool and the **Underlay** controls are in the canvas toolbar;
- a freehand gesture on the canvas becomes a chain of Bézier curves in **one** command (the status bar reads `OK: stroke.add — n Bézier segments`);
- the component inspector offers the trace entry point;
- **zero console errors** in the whole session.

## Defects found and fixed during the gate

- **The stabiliser made the stroke *worse*.** The first version smoothed the position with an exponential average but took the velocity from the raw step, so the prediction amplified the tremor: the direction change of a jittery line went **up** (30.6 rad → 69.9 rad). The velocity is now read over at least two samples of the *smoothed* path, which cancels the tremor exactly and leaves the trend.
- **The boundary of a picture was never found.** The first chaining of the boundary edges stopped after two points (the loop was compared against the wrong corner), so every picture came back as "no silhouette found". The chaining now follows the edges until it returns to the start.
- **The crack boundary of a square is not a square.** The first implementation followed the *cell centres*, which gives a staircase; it now follows the crack between the object and the background, so the silhouette of a square is a square.

## Deviations from the plan

- **The freehand gesture is its own tool, not the pen.** The plan says *"pen mode in `SketchView.tsx` dispatches `curve.add`"*. The pen is a click-to-place tool (a corner, a dragged handle) and the maker relies on it; overwriting it with a gesture would take that away. A **Freehand** tool (F) was added next to it.
- **The gesture is added with a new command `stroke.add`, not with `curve.add`.** A curve in this model holds **one** segment, and a fitted spline is a chain of them. Adding the chain with one `curve.add` per segment would make the gesture N undo steps, and the plan's own acceptance criterion is *"a freehand gesture becomes an editable curve **in one action**"*. `stroke.add` adds the whole chain in one command and one undo step.
- **`UnderlayRecord` carries three optional fields more than the plan lists** — `originMm` (where the top-left corner of the picture sits) and `pixelWidth`/`pixelHeight` (its natural size). Without them the picture can only ever sit at the origin with an unknown size, and the scale control would have nothing to scale.
- **The trace is a command (`component.trace`), not only an app helper.** That is what makes it reachable from the command line (invariant I10) and reproducible from the document (invariant I1) — and it puts the tracing in the one place that is allowed to change the document.

## Boundary

- The stabiliser smooths the **trail**, not the intent: a maker who means a sharp corner should use the pen. The freehand tool is for the flowing parts of a piece — a hook, a bail, a swirl.
- The traced outline follows **what the picture shows**, not what the part is: a photo has perspective, a shadow and a lens. The traced outline is a starting point that the maker adjusts, and the makeability engine measures the outline that is really in the document.
- The picture is binarised with one luminance threshold (128 by default). A picture of a transparent stone on a white bench is a different problem from a black stone on a white bench; the first needs the alpha channel, the second the luminance. The threshold is a starting value, not a promise.
- The picture lives inside the document, so a project with a big photo has a big JSON file. That is the price of "it survives a reload"; a maker who does not want it can remove the underlay at any time.
- The trace of a picture needs the pixels of the image, which only the browser has. The app reads them, reduces them to contour points and puts **the points** in the command — so the command log stays replayable without carrying the picture twice.
- The freehand curve is a wire path like any other: the makeability engine measures its bends. A shaky gesture that survived the stabiliser can still be a bend the wire cannot hold — and that is the engine doing its job.
- E28 (the printable guide, the SVG/PDF peg diagram, STEP/STL) is still ahead.

## E27 exit criteria

- [x] An image underlay can be placed at a known scale, toggled and persists.
- [x] The stabiliser removes the raw jitter and the stroke stays inside a documented tolerance of the input.
- [x] A freehand gesture becomes an editable curve in one action (one command, one undo step).
- [x] A traced outline is editable curve data, not a frozen bitmap shape.
- [x] The trace entry point and the underlay controls are reachable without the command line.
- [x] Every advertised command parses under `parseCommandLine` (invariant I10).
- [x] The new panel fields go through the panel registry (invariant I13) — the underlay reaches the panels through `PanelContext`.
- [x] `npm run typecheck`, `npm test` and the production build are green.
- [x] `docs/e27-sketch-input-gate.md` written; traceability rows REQ-110…113 added.

## Not included

- E28 — the printable guide: the SVG/PDF peg diagram, the cut-list file, the assembly checklist, STEP/STL where they are relevant.
- **AI vectorisation**: a picture is binarised and its silhouette followed, not recognised.
- **Multi-touch and tablet polish**: one pointer, one gesture.
- The maker cannot yet **save a traced outline as a technique** — the library (E26) holds parametric parts, and a traced outline is not one of them.
