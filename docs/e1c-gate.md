# E1C gate — parametric sketch objects and live 2D viewport

Status: **PASS**

## Implemented

- `Project` now carries `objects`, `features`, `materials`, `calibrations`, `jigs` and `exports` records in addition to the stable id-order arrays
- typed commands:
  - `sketch.add` creates a `SketchObject` plus a linked `Feature`
  - `sketch.rename`
  - `curve.add` for line / arc / cubic segments with validation
- deterministic command ids: `dispatch` normalizes create commands with `par_/sk_/feat_/crv_` ids derived from project id and sequence, so serialized logs replay exactly
- command-line drawing commands:
  - `sketch <name>`
  - `rename <sketchId> <name>`
  - `line [sketchId] x1 y1 x2 y2`
  - `circle [sketchId] cx cy r`
  - `arc [sketchId] cx cy r startDeg sweepDeg`
  - `cubic [sketchId] x0 y0 x1 y1 x2 y2 x3 y3`
- active-sketch resolution for drawing commands
- deterministic parameter expression evaluation with `mathjs`
- SVG 2D viewport rendering all sketch curves with fit-to-bounds, closed-curve fill, selection and analytic centreline length
- feature tree shows parameters with evaluated values, sketches, curves and background jobs

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 12 passed (12), Tests 39 passed (39)
npm run build      -> ✓ built in 29.87s
```

## Boundary

3D viewport, sweep to wire solids, constraints, Booleans and STEP AP242 export remain next. All geometry must continue to go through `GeometryKernel`; the SVG view is only a derived 2D projection of document curves.
