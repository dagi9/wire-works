# The technique toolbox

The library holds **parametric** techniques: a technique is a set of parts, wire
paths, relations and checks with numbers you can change — never a frozen shape.
The built-in catalogue carries the twelve techniques below; the maker's own
entries live beside them in the library panel and survive a restart.

To insert one, open the **Library** panel, choose the technique and select
**Insert**. The configuration form shows the editable stone, bead, pin and wire
dimensions before the technique is placed.

## The techniques

### `rcp_bezel_stone` — a bezel-set stone

A continuous wire frame around the girdle of the stone. Parameters: `stoneWidthMm`
(8), `stoneHeightMm` (6), `stoneDepthMm` (4), `wireDiameterMm` (0.8),
`clearanceMm` (0.2). The frame is derived: it grows until its corner radius
keeps the working gap, so it can be peg-formed on the jig.

### `rcp_prong_stone` — a prong-set stone

Four prongs around the girdle. Parameters: `stoneWidthMm`, `stoneHeightMm`,
`stoneDepthMm`, `wireDiameterMm` (0.6), `prongHeightMm` (3). The prongs stand
beside the stone, never through it.

### `rcp_wrap_stone` — a wire-wrapped stone

The wire is wrapped around the stone on the mandrel by hand. Parameters:
`stoneWidthMm`, `stoneHeightMm`, `stoneDepthMm`, `wireDiameterMm` (0.8),
`turns` (3). This one is **bench work**, not jig work.

### `rcp_bail_for_bead` — a bail for a bead

A small loop above the bead that a jump ring can pass through. Parameters:
`beadDiameterMm` (6), `holeDiameterMm` (1.1), `wireDiameterMm` (0.8),
`bailLengthMm` (6).

### `rcp_head_pin_bead` — a bead on a head pin

The bead sits on a purchased head pin; the pin is a finding, not a wire to cut.
Parameters: `beadDiameterMm`, `holeDiameterMm`, `pinLengthMm` (30),
`wireDiameterMm` (0.81).

### `rcp_eye_pin_loop` — an eye pin with a loop

A loop for the eye of an eye pin. Parameters: `loopDiameterMm` (2),
`wireDiameterMm` (0.81), `pinLengthMm` (30).

### `rcp_jump_ring` — a jump ring

The wire is coiled and cut; the ring is then closed at the bench. Parameters:
`outerDiameterMm` (5), `wireDiameterMm` (1.29, 16 g).

### `rcp_coil` — a coil

A round coil of wire — the base of a spiral, a scroll or a bead frame.
Parameters: `outerDiameterMm`, `wireDiameterMm`, `turns`.

### `rcp_spiral` — a spiral

A spiral fitted with Hermite tangents from the true spiral, so it does not
overshoot the way a Catmull–Rom spline does.

### `rcp_ear_wire_attach` — attaching an ear wire

The ear wire is a purchased finding: it hangs on a jump ring that is closed
around the loop of the section.

### `rcp_cuff` — a cuff

An open circle of wire. Parameters: `diameterMm`, `wireDiameterMm`.

### `rcp_ring` — a ring

A closed circle of wire. Parameters: `diameterMm`, `wireDiameterMm`.

## Using the library

- The **Library panel** lists the built-in entries and the maker's own ones.
- An entry is **parametric**: changing a number changes the instance in the
  document — the maker can still edit the result.
- **Resin is not a library part**: a pour belongs to the project it is poured
  in, so resin stays a component of the document.
- A technique is inserted as a **group** — a named wire section — because the
  cut list and the jig work per named section.
- The maker's own entries are saved on the machine (the user-data folder in the
  desktop build, `localStorage` in the browser build). They are not part of the
  document, so a shared project file carries no private library.
- The library cannot read the material batch of the project it lands in, so the
  wrap frame assumes the conservative temper factor of 3 × wire Ø. Change the
  corner radius afterwards when the wire is softer.

## The catalogue of parts

The built-in catalogue carries the wire gauges (12–28 g), the bead seeds (a 2 mm
spacer with a 0.6 mm bore up to a 10 mm round with a 1.4 mm bore), the finding
seeds (jump rings 10–18 g, ear wires, head pins, eye pins, clasps, bails) and
the resin pour defaults.

The catalogue is built in first; the maker's own entries are added to it. There
is no CSV import — an entry is a parametric description, not a spreadsheet.
