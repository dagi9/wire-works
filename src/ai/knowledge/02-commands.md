# The command line of the app

Every verb below is parsed by the app's own command line. The assistant runs
**only** these verbs — that is the whole of its reach. If a verb is not here,
the assistant cannot do it.

## The document

| Command | What it does |
|---|---|
| `name <name>` | Rename the project. |
| `tol modelling <mm>` / `tol fabrication <mm>` / `tol print <mm>` | Set a tolerance. `print` is the allowed error per 100 mm of a printed sheet. |
| `sketch <name>` | Start a sketch (it becomes the active sketch). |
| `rename sk_xxx <name>` | Rename a sketch. |

## Drawing the wire

| Command | What it does |
|---|---|
| `line x1 y1 x2 y2` | A straight wire run. |
| `circle cx cy r` | A closed circle of wire. |
| `arc cx cy r startDeg sweepDeg` | An arc: centre, radius, start angle and **sweep**, both in degrees. |
| `cubic x0 y0 x1 y1 x2 y2 x3 y3` | A cubic Bézier segment. |
| `shape rect cx cy w h` / `shape ellipse cx cy rx ry` / `shape polygon cx cy r sides` / `shape star cx cy r rInner points` | A primitive shape. |
| `curve split <curveId> [t]` | Split a curve at a parameter (0.5 = the middle). |
| `curve splitat <curveId> <curveId>` | Split where two curves cross. |
| `curve offset <curveId> <mm>` | Offset a curve. |
| `curve fillet <curveId> <curveId> <radiusMm>` | Round the corner of two curves. |
| `curve wire <curveId> <mm|off>` | Set (or clear) the wire diameter of a curve. |
| `curve delete <curveId>` | Delete a curve. |
| `mirror <x1 y1 x2 y2>` | Mirror the selection about a line. |
| `strand <text>` | Make a strand feature from the selection. |

A drawing command may start with a sketch id (`line sk_abc 0 0 30 0`); without
it the command lands in the active sketch.

## Sketch-first input (E27)

| Command | What it does |
|---|---|
| `underlay data:<dataUrl> mmPerPx=<mm> [opacity=<0..1>] [locked=true] [origin=<x> <y>] [px=<w> <h>]` | Put a picture under the active sketch at a known scale. |
| `underlay remove` | Take the picture away. |
| `stroke <x1 y1 x2 y2 …> [spacing=<mm>]` | Add a stabilised freehand stroke as one chain of editable Béziers. |
| `trace <componentId> curve <curveId>` | Trace a curve into the outline of a component. |
| `trace <componentId> points <x1 y1 x2 y2 …>` | Trace points into the outline of a component. |

## The parts of the piece

The numbers come first; a name and `key=value` options may follow.

| Command | What it does |
|---|---|
| `stone add <widthMm> <heightMm> <depthMm> [name] [x=<mm> y=<mm>]` | A stone. |
| `bead add <outerMm> <holeMm> [name] [x=<mm> y=<mm>] [material=…]` | A bead. |
| `resin add <widthMm> <heightMm> <depthMm> [name] [x=<mm> y=<mm>]` | A resin region. |
| `finding add <type> [name]` | A finding: `earring-hook`, `jump-ring`, `head-pin`, `eye-pin`, `clasp`, `bail`, `connector` (the aliases `hook`, `ring`, `headpin`, `eyepin` also work). |
| `component remove <componentId>` | Remove a part. |

## Named sections

| Command | What it does |
|---|---|
| `group add <name> [memberId …]` | A named section. |
| `group rename <groupId> <name>` | Rename it. |
| `group join <groupId> <memberId …>` | Add members. |
| `group leave <groupId> <memberId …>` | Remove members. |
| `group lock` / `group unlock` | Lock it against accidental selection. |
| `group hide` / `group show` | Hide it from the canvas (it stays in the document). |
| `group delete <groupId>` | Remove the grouping — the members stay. |

## Intent

| Command | What it does |
|---|---|
| `param <name>=<expression>` | A parameter (an expression in mm). |
| `param set <name>=<value>` | Change it. |
| `param remove <name>` | Remove it. |
| `relation wrap <componentId> <curveId> wire=<mm> [clearance=<mm>] [corner=<mm>]` | Wrap the wire around the part. |
| `relation tangent <componentId> <curveId> [clearance=<mm>]` | Keep the wire tangent to the part. |
| `relation concentric <componentId> <componentId>` | Keep two parts concentric. |
| `relation symmetric <componentId> <componentId> [axis=x\|y]` | Mirror one against the other. |
| `relation offset <componentId> <curveId> <mm>` | Keep a distance. |
| `relation length <curveId> <curveId>` | Match a length. |
| `relation remove <relationId>` | Remove it. |

## The toolbox

| Command | What it does |
|---|---|
| `library add <kind> <name> [key=value …] [tag=…]` | Save a part, a technique or a recipe in the maker's library. The kinds are `stone`, `bead`, `finding`, `technique`, `recipe`. |
| `library remove <entryId>` | Remove it. |
| `recipe <id> [key=value …] [x=<mm> y=<mm>]` | Insert a technique. The ids are `rcp_bezel_stone`, `rcp_prong_stone`, `rcp_wrap_stone`, `rcp_bail_for_bead`, `rcp_head_pin_bead`, `rcp_eye_pin_loop`, `rcp_jump_ring`, `rcp_coil`, `rcp_spiral`, `rcp_ear_wire_attach`, `rcp_cuff`, `rcp_ring`. |

## The jig and the bench

| Command | What it does |
|---|---|
| `jig v2 [name] [wire=<mm>] [radius=<mm>] [material=steel\|brass\|acrylic]` | The smart jig: the peg board, the operation sequence and the cut list. |
| `jig [name]` | The first generator (the flat panel). |
| `ring` / `pendant` / `cuff` | A product generator with its own parameters. |

## Materials, measurements and release

| Command | What it does |
|---|---|
| `material supplier=… product=… lot=… alloy=… temper=dead-soft\|half-hard\|full-hard surface=bare\|coated nominal=<mm> [measured=<mm>] [ovality=<mm>] [mass=<g/m>] [stock=<mm>]` | A material batch. |
| `calibration <materialId> <measuredMm> <nominalMm> <surfaces> [tempers]` | A calibration record. |
| `fixture <name> <type> [mandrels=…] [notes=…]` | A calibration fixture. The type is `mandrel`, `angle-bend`, `coil`, `pull-through`, `surface` or `other`. |
| `measure batch=… fixture=… type=… date=… operator=… specimen=… method=… [raw_x=…] [derived_x=…] [valid=false]` | Record a bench measurement. |
| `measure reject <measurementId> <reason>` | Reject a measurement. |
| `specimen batch=… [desc=…] [feature=…] [strand=…] [quantity=…] [expected=<mm>] [unit=mm]` | A physical test specimen. |
| `test result <specimenId> value=<mm> [unit=mm] [accepted=true\|false] [reason=…]` | The result of a physical test. |
| `release feat_xxx Preview\|ManufacturingValidated` | The release label of a feature. |

## The weave (see the weave fork)

| Command | What it does |
|---|---|
| `weave generate <pattern> [width=…] [height=…] [ends=…] [picks=…] [base=…] [wire=…]` | A woven panel, a twisted cord or a whip-stitch. The weaving is owned by the weave provider. |
| `weave param <weaveId> <key>=<value>` | Change a parameter of a weave. |
| `weave edit <weaveId> flip=… move=… base=… addpick=… addend=…` | A hand-made change on top of the recipe. |
| `weave resolve <weaveId>` | Drop the hand-made changes. |
| `weave batch <weaveId> <materialBatchId>` | Bind a weave to a material batch. |
| `weave remove <weaveId>` | Remove it. |

## The exports

The exports are buttons, not verbs: **Export JSON** (the project master),
**Export SVG 1:1**, **Export jig sheet** (the board at its real size with every
drill coordinate), **Export cut list** (printable, per named section),
**Export checklist** (printable, the order of the work), **Export peg CSV** (for
machines), plus DXF, STEP AP242, STL and the weave cut list.
