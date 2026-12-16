# The smart jig and the bench

The smart jig (v2) is the reason this app exists. It does not sample the
sketch — it **reads** the design: every wire is classified, every bend gets a
peg sized from the radius the wire can hold in its temper, and the work that is
not peg work is said out loud.

## What the jig derives

- **The pegs.** Every peg has a role, a diameter, a position, an exposed length
  and a cut length.
  - `form` — the peg a free bend is formed around.
  - `corner` — the peg at a corner.
  - `anchor` — the peg the wire is anchored on before the first bend.
  - `wrapPost` — a post the wire is wrapped around (at least 6 × wire Ø).
  - `mandrel` — a seat for a stone or a bead (the stone width, the bead
    diameter). A mandrel is **seated**, not hammered.
  - `stop` / `depth` — the pegs that set the length of the wire.
- **The diameter.** The peg diameter comes from the bend: `pegØ = 2 × max(1.5, R − Ø/2)`.
  The wire bends *around* the peg, so a tighter radius needs a thinner peg.
- **The board.** The pegs are placed on an MDF sheet (300 × 200, 400 × 300,
  600 × 400, 900 × 600 mm), 12 mm thick, with a 10 mm edge margin. The minimum
  spacing is twice the bigger peg plus 2 mm.
- **The operation sequence.** Saw, drill, hammer, form, wrap, trim, attach,
  lift off — in the order the bench needs.
- **The bench steps.** The work that is not peg work: closing a jump ring,
  wrapping a stone, attaching a finding, threading a bead, pouring resin.
- **The cut list.** Per named section: the centreline length, the trim
  allowance, the length to cut, the number of bends, the parts the section
  carries — and the stock to buy.

## The bench outputs (E28)

| Output | What it is |
|---|---|
| **The jig sheet** | A 1:1 SVG of the board: the outline, every hole at its drill coordinate, a numbered peg map, the peg schedule, the operation summary and the 100 mm verification bar. Print at 100 % / actual size, measure the bar, then drill. |
| **The cut list** | A printable page per named section (HTML or Markdown) with the numbers the app shows — the sheet and the screen cannot disagree. |
| **The assembly checklist** | The derived operation sequence with the bench steps merged in, plus the tools to have on the table. |
| **The peg CSV** | The peg schedule for machines and interchange — not the bench sheet. |

Every generated file is recorded in the export manifest, so the project carries
the list of what was made from it.

## The order at the bench

1. Print the jig sheet, measure the 100 mm bar against the print tolerance
   (0.2 mm per 100 mm by default). If the bar is out, fix the print before you
   drill.
2. Saw the board, mark the datum (the lower-left corner of the peg schedule is
   the origin).
3. Drill the holes: the number, the diameter and the coordinates are in the
   schedule.
4. Hammer in the nails; **seat** the posts and the mandrels.
5. Cut the nails to the recorded cut length; leave the recorded exposed length
   above the board.
6. Anchor the wire, form the bends in the order of the peg schedule, wrap the
   wraps, seat the parts on the mandrels.
7. Set the wire against the stop and depth pegs and trim the tails.
8. Do the bench work: close the jump rings, attach the findings, pour the resin.
9. Lift the piece off with the pliers — do not lever against the board.

## The physical test

A jig is a plan, not a release authority. The app records the bench work through the **Bench** menu and panel:

- **Material batch…** records the supplier, product, lot, alloy, temper,
  surface, nominal diameter, and the measured diameter, ovality, mass per metre
  and stock length when they are known.
- **Calibration set…** links measured and nominal diameters to the relevant
  surfaces and tempers.
- **Fixture…** records a mandrel, angle-bend, coil, pull-through, surface or
  other fixture, with its mandrels and notes.
- **Measurement…** records the batch, fixture, type, date, operator, specimen,
  method, raw readings and derived values such as a springback factor.
- **Specimen…** records the physical test specimen and its expected result.
- **Result…** records the measured result. Inside the fabrication tolerance the
  bench accepts it.
- **Release…** changes a feature's release label, and permits
  `ManufacturingValidated` only when the evidence supports it.

The app then upgrades its own confidence: the springback factor becomes
`Measured`, the bend radius becomes `Interpolated` inside the calibrated range.

## The weave

The weaving lives behind the `WeaveProvider` contract: the core keeps the
contract and the document model, the fork keeps the algorithm. The core ships a
built-in engine and a stub that says plainly that the weaving comes from the
weave fork. A document with a woven panel opens in both.
