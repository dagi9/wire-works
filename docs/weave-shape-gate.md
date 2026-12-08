# Woven shape gate — weaving an arbitrary shape

Status: **PASS.** The weave engine grew a fourth technique: a **woven shape**.
The base wires are bent into an arbitrary 2D shape and bound by a weaving wire
that crosses the whole stack at every station. The panel, the cord and the
whip-stitch are untouched.

## What a woven shape is

A woven shape is a **compound object**: `N` base wires (the outline, bent) plus
`M` weaving wires (the picks), each pick crossing the whole stack of base
wires. The number of base wires, their thickness, the number of stations and
where the weave happens are all the maker's to choose.

Two ways of crossing, behind one switch:

| mode | the base wires | the weaving wire | the cell means |
|---|---|---|---|
| **threading** | copies of the outline stacked on top of each other — a bundle of hoops | climbs through the stack, changing side in the gap between two hoops | **U** = inside the hoop, **D** = outside it |
| **crossing** | copies of the outline stepped outwards *and* upwards — nested rings | spirals outwards across the rings | **U** = under the ring (the ring is over), **D** = over it |

Both modes speak the panel's language: the same interlacement matrix (rows are
stations, columns are base wires), the same contact offset, the same bend
rules and the same diagnostics.

## The geometry

- **The outline** (`src/features/weave/engine/geometry/outline.ts`) is measured
  along its length: an arc-length table, a tangent and an outward normal at
  every station, the perimeter, and an offset copy for the nested rings. Arcs
  stay arcs — the base wires are built from the outline's own segments, not
  from a flattened polyline.
- **The transition** (`laneTransition` in `shapeWeave.ts`) is the panel's dive
  written for any lane: the wire travels along `u` and steps sideways along
  `v`, and the two tangent arcs have the radius
  `R = (d² + Δ²) / (4·|Δ|)`. The panel's own `diveTransition` was **not**
  touched, so a legacy panel still replays byte for byte.
- **The contact** is the panel's: `h = ½(base Ø + weave Ø)`. The pick touches
  every hoop, inside or outside, and never overlaps it.
- **The rim** is the threading mode's own rule: the pick has to slip over the
  rim of a hoop to reach the other side, so the stack must be at least `2h`
  apart. A tighter stack is refused with *rim-clearance*.
- **The bend** is checked against the same thresholds as the panel: below 1×
  the wire diameter the bend is impossible, below 1.5× it is tight, below the
  target it is worth knowing.

## The stations

A station is a place along the outline where a weaving wire may cross.

- The stations divide the outline evenly: `s = (k+0.5) · perimeter/M`.
- A station that is switched off leaves a bare stretch of outline. The
  remaining weaving wires **close up and divide the outline evenly again** —
  the panel's re-spacing behaviour, with the interlacement row travelling
  with its station so the rhythm follows the station and not the position.
- The stations are switched off one at a time, in runs (shift-click or a drag
  across the strip), or by clicking the marker on the outline on the canvas.

## The maker's controls

| control | where | what it does |
|---|---|---|
| outline | the new-weave form | a circle, a rectangle, a polygon, a star, or the curves drawn on the canvas |
| base wires | the form and the panel | how many base wires the stack has |
| base Ø / weave Ø | the form and the panel | the thickness of the two wires |
| stations | the form and the panel | how many weaving wires there are |
| stack pitch | the form and the panel | how far apart the base wires sit across the stack |
| nest step | the form and the panel | how far the nested rings step outwards |
| crossing | the form and the panel | threading (inside and outside) or crossing (under and over) |
| follow the sketch | the panel | re-reads the shape from the sketch every time the piece is rebuilt |
| the drawdown | the panel | a cell of the interlacement turns over when it is clicked |
| loop / wave / drawn curve | the panel, per base wire | shapes one base wire by hand |

The outline is a **snapshot** by default; *follow the sketch* is the opt-in
that keeps the piece in step with the drawing.

The hand-made shapes are **deltas**, not finished wires: they are applied
again after every solve, so a loop survives a change of the recipe and a base
wire that was replaced by a drawn curve can still be pulled in 3D.

## The bench quantities

| technique | quantity | how it is measured |
|---|---|---|
| woven shape | length around the outline | along the bent base wire |
| woven shape | distance between two weaving wires | centre to centre, along the outline |
| woven shape | height of the stack | from the lowest hoop to the highest |
| woven shape | width across the bundle | innermost ring to outermost ring |
| woven shape | distance between two base wires | the stack pitch |
| woven shape | length of one weaving wire | tip to tip, tails included |

The quantities of the other techniques did not change: the panel still has its
band width, pick pitch, dive gap, base pitch and weft length; the cord its
diameter and lay length; the whip-stitch its coil diameter and coil pitch.

The cut list of a woven shape is **N base wires and M weaving wires** — the
weaving wire is many short pieces, one per station, and that is what the maker
cuts.

The assembly script of a woven shape is its own: bend the hoops (or the
rings), stack them, thread the weaving wires through the stack (or spiral
them across the rings), keep the stations even, watch the bend, trim the tails.

Every prediction carries `Heuristic` confidence: the geometry is exact, but the
hand tension and the springback are not. A woven shape therefore stays
`Preview` until a test piece confirms it.

## The command line

```
weave technique=shape shape=circle r=20 bases=3 stations=24 base=1 weave=0.8
weave param <id> mode=crossing stackpitch=3
weave edit <id> station=4 on=false
```

`weave` is an alias for `weavewire`; `wire=` is not required for a shape (the
base wire is 1 mm and the weaving wire 0.8 × the base wire by default).

## What did not change

- The legacy version 1 weave is byte-identical: a version 1 document still
  replays to the same bytes, and `WeaveObject` did not grow a field that a
  legacy document would carry. The outline lives inside the version 2 recipe,
  and the new recipe fields are optional and only written for
  `technique: 'shape'`.
- The provider boundary is untouched in shape: `src/features/weave/provider.ts`
  gained `'shape'` in its technique union and nothing else. The engine still
  never reaches into the project.
- The document format stays `wireworks.project/0.1`.
- The panel's dive, the panel's diagnostics and the panel's quantities are
  exactly as they were.

## Three decisions worth naming

- **The canvas click toggles the station under the pointer, in both
  directions.** A bare stretch of outline does nothing: switching a run of
  stations on or off is the job of the strip in the Weave panel, where the
  maker can see the whole rhythm at once.
- **The drawdown is the place where a cell turns over.** On a panel the
  crossings on the canvas are clicked; on a woven shape every crossing of a
  station sits on the outline, right next to the station marker, so the
  drawdown — the rows are the stations, the columns the base wires — is the
  clearer place to do it.
- **The weaving wire is many pieces.** A station that is switched off is a
  station without a weaving wire — not a continuous wire with a gap in it. The
  cut list says so: `N` base wires and `M` weaving wires.

## Evidence

```
tests/shape-weave-spike.test.ts     1 test   (the picture gate: the bundle and the
                                              nested rings, drawn and written to the
                                              temp folder)
tests/weave-v5-shape-weave.test.ts  11 tests  (the geometry: the outline, the bundle,
                                              the threaded pick, the bend, the nested
                                              rings, the bare stretch, the diagnostics,
                                              the advice the diagnostics give)
tests/weave-v5-shape-document.test.ts 14 tests (the engine, the document, the command
                                              line, the byte-for-byte replay)
tests/weave-v5-shape-ui.test.tsx      8 tests (the form, the station strip, the
                                              crossing switch, the drawdown, the
                                              per-wire shapes)
tests/weave-v5-shape-bench.test.ts    7 tests (the metrics, the bench quantities, the
                                              cut list, the assembly script)
Test Files  75 passed (75)   Tests  993 passed (993)
npm run typecheck → tsc --noEmit ✓
```
