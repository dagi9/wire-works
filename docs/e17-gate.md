# E17 gate — Shape tools, knife, SVG import

Status: **PASS.** Fifth phase of the design-freedom track.

## What shipped

### Shape tools (rect / ellipse / polygon / star)
- `src/geometry/shapes.ts` — pure generators: `rectSegments` (4 lines), `ellipseSegments` (4 cubics, kappa-exact), `polygonSegments` (n lines, first vertex at top, closed ring), `starSegments` (2n lines, alternating outer/inner radius). All validated (`sides ∈ [3,256]`, `points ∈ [3,128]`, radii > 0, inner < outer).
- Interactive tool (`Shape`): drag from corner/centre — `Rect`, `Ellipse` (corner-to-corner), `Polygon` (hexagon, drag for radius), `Star` (5-point, drag for outer radius). Drag ghost previews the exact edges; releasing commits one atomic `shape.add` command. Tiny drags fall back to a sensible default size. Committed shapes are auto-selected so they can be styled/moved immediately.
- New command `shape.add { shape, params, idSeed }` — creates all edge curves in one undo step, deterministic ids (`${idSeed}_${i}`), full segment validation.
- CLI: `shape rect cx cy w h` · `shape ellipse cx cy rx ry` · `shape polygon cx cy r [sides]` · `shape star cx cy rOuter rInner [points]`.
- Keyboard: `R` rect · `E` ellipse · `N` polygon · `S` star.

### Knife tool
- `K` or toolbar. Click a curve → `curve.split` at the nearest point to the cursor (exact closed-form projection for lines and arcs — `nearestOnCurve` upgraded from sampled/golden-section to closed-form for line/arc, golden-section retained for cubics). Refusal inside ±1e-3 of the parametric ends with a status message. Splits arcs too.

### SVG import
- `src/app/svgImport.ts` — `parseSvg(text, fallbackName)`: full `<path>` command set (M L H V C S Q T A Z, absolute + relative), `line`, `rect` (plain corners), `circle` (full-arc), `ellipse` (4 cubics), `polyline`, `polygon`, `transform` chains (`matrix/translate/scale/rotate/skewX/skewY`), nested groups, `defs/style/text/...` ignored. SVG y-down is flipped to document y-up; 1 unit = 1 mm; `viewBox` is **not** rescaled (documented pass-through).
- Circular arcs stay `ArcSegment`s; elliptical arcs (and arcs under non-uniform/skew transforms) are flattened to cubics — never corrupted into wrong arcs. Quadratics are elevated to cubics. Reflection commands (S/T) use reflected control points.
- New command `svg.import { name, curves, idSeed, sketchId?, featureId? }` — creates **one new sketch** per file atomically (feature + curves), replayable, deterministic ids. Undo removes the whole import; redo restores it.
- Toolbar: `SVG` file input next to Import (JSON). `Import failed:` status on parse errors. Parse errors include the parser message.

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 34 passed (34)  Tests 187 passed (187)   (was 31/155; +3 files, +32 tests)
npm run build      -> ✓ built in 59.72s
```

New tests: `tests/e17-shapes.test.ts` (11 — generators, validation, `shape.add` atomicity/determinism/replay, `svg.import` command), `tests/e17-svg.test.ts` (12 — path grammar, arc endpoint parameterization, radius scale-up, y-flip, transforms, defs skipping, error paths), `tests/e17-canvas.test.tsx` (5 — knife splits line to two lines and rejects endpoint clicks; rect drag commits 4 edges + auto-selection; star click places 10-edge default; ellipse drag → 4 cubics on the dragged bounds).

Browser verification on the running production build: `Knife`, `Rect`, `Ellipse`, `Poly`, `Star` toolbar buttons render and arm their tools (readout shows `rect: drag to size…`), `SVG` import input present, **zero console errors**. Non-mutating checks only — the live document was not edited (mutation paths are covered by the automated tests).

## Deferred (explicit)

- `rect` `rx`/`ry` rounded corners (plain corners only), `viewBox`/`preserveAspectRatio` scaling (units pass through 1:1 mm), `<use>`/`<use>`-referenced shapes, gradient/`style` attribute parsing, text elements, CSS.
- Shape tool parameters beyond drag (typed sides/points) — CLI `shape polygon`/`shape star` accept explicit counts; canvas uses 6/5 defaults.
- Boolean ops remain deferred per the plan (no contour/path object yet).
