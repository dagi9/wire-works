# The numbers of the workshop

These are the rules the app encodes. The assistant must quote them with their
source, and must say when a number is a workshop rule (heuristic) rather than a
measurement.

## Temper and bend radius

The minimum bend radius is a multiple of the wire diameter, and the multiplier
depends on the temper of the wire:

| Temper | Factor | Minimum bend radius |
|---|---|---|
| dead-soft | 1.0 × Ø | 0.81 mm on 20 g (Ø 0.81) |
| half-hard | 2.0 × Ø | 1.62 mm on 20 g |
| full-hard | 4.0 × Ø | 3.24 mm on 20 g |
| unknown | 3.0 × Ø | 2.43 mm on 20 g |

The bend is made **around** a peg: `R = pegØ / 2 + wireØ / 2`. A wire that has
to hold a tight radius is the reason a peg is sized from the radius, not the
other way round.

**Springback.** Half-hard and full-hard wire springs back when it is released.
The app predicts a springback factor of 1.0 until there is a measurement; with
valid `mandrel-wrap-unload` or `controlled-bend-unload` measurements it uses the
mean of the measured factors. Bend the wire slightly oversize, check it on the
mandrel, and record the result — that is how the factor becomes `Measured`.

## Wire gauges (AWG / jewellery wire)

The catalogue carries the AWG series; the jewellery working range is 12–28 g.

| Gauge | Ø mm | Gauge | Ø mm | Gauge | Ø mm |
|---|---|---|---|---|---|
| 28 | 0.36 | 22 | 0.64 | 16 | 1.29 |
| 26 | 0.41 | 20 | 0.81 | 14 | 1.63 |
| 24 | 0.51 | 18 | 1.02 | 12 | 2.05 |

(The full table runs from 0000 = 11.684 mm down to 40 = 0.081 mm.)

What the gauges are for in this workshop:

- **28 g** — coil detail, the finest wrap.
- **26 g** — fine wrap.
- **24 g** — wrapping wire.
- **22 g** — wrap and bail wire.
- **20 g** — components and earring wire (the default wire of the app).
- **18 g** — earring wire and jump rings.
- **16 g** — jump rings and bracelets.
- **14 g** — bangles and cuffs.
- **12 g** — heavy cuffs.

## Beads: the bore decides the wire

The rule of thumb of the workshop (the `BEAD_HOLE_GAUGE_RULES` table):

| Bore | Wire that fits |
|---|---|
| 0.8 mm | 20 g |
| 1.0 mm | 20 g |
| 1.3 mm | 18 g |
| 1.6 mm | 16 g |
| 2.0 mm | 14 g |

The **exact** answer keeps a clearance of 0.1 mm between the wire and the wall
of the bore: a 1.0 mm bore takes 20 g (0.81 + 0.1 = 0.91 ≤ 1.0), a 0.8 mm bore
only 22 g (0.64 + 0.1 = 0.74 ≤ 0.8, but 20 g does not fit). The app checks this
as `beadHolePassability`.

## Findings

- **Jump rings** are 10–18 g. The bore of a jump ring is its **inner**
  diameter: `inner = outer − 2 × wireØ`. A 4 mm 18 g ring has a 1.96 mm bore.
- **Earring hook**: 20 mm long, 0.8 mm wire, 1.2 mm eye.
- **Head pin**: 30 mm, 0.6 mm wire. **Eye pin**: 30 mm, 0.6 mm wire, 1.5 mm eye.
- **Bail**: 6 mm, 0.6 mm wire, 1.2 mm hole. **Clasp**: 12 mm, 0.8 mm wire.
- A finding is a **purchased** part: it is attached at the bench, never formed
  on the board. The app says so as a bench step.

## Loops and wraps

- A P-loop, an eye-loop or a wrapped loop takes **3–4 turns** of the wire
  around the post (the default is 3).
- One turn of wire around a post of diameter `d` consumes `π × (d + wireØ)`;
  three turns around a 4.8 mm post (6 × 0.8 mm wire) consume about 53 mm.
- A wrap post is at least **6 × the wire diameter** wide, so the wire has
  something to grip.
- A closed loop of wire has to be closed by hand — a peg board cannot close it.

## The stone seat

- The working gap between the wire and the stone is **0.2 mm** by default
  (the clearance of a bezel seat).
- The frame that goes around a stone grows until its corner radius keeps the
  working gap: `r − √2 (r − d)`.
- A stone is **never** peg-formed: the wire is wrapped around the stone on the
  mandrel by hand.

## Resin

- The default pour is 3 mm deep in two layers, 120 s of UV per layer at 40 W.
- The maximum depth of one pour is **6 mm**; the minimum layer thickness is
  **1.5 mm**; the shrinkage factor is **2 %**.
- A resin region is a volume, not a solid: it never collides with a stone or a
  wire, but it must **contain** the parts that belong in it.

## The peg board

- The board is MDF by default, 12 mm thick, with a 10 mm edge margin.
- The MDF sheets the app knows: 300 × 200, 400 × 300, 600 × 400, 900 × 600 mm.
- A peg must be at least 2.5 mm and at most 12 mm in diameter; the minimum
  spacing is twice the bigger peg plus 2 mm.
- A default peg is 6 mm, 18 mm exposed, cut 33 mm.
- A nail is hammered in; a **post** (a wrap post or a mandrel) is **seated**,
  not hammered.

## Tolerances of the app

| Tolerance | Default | What it means |
|---|---|---|
| modelling | 0.01 mm | The geometry kernel and the display. |
| fabrication | 0.25 mm | The acceptance band of a fabricated part. |
| print scale | 0.2 mm per 100 mm | The allowed error of a printed 1:1 sheet — measure the 100 mm verification bar before drilling. |

## The labels of confidence

- `Exact` — analytic geometry (a centreline length).
- `Measured` — a bench measurement is behind it.
- `Interpolated` — inside a calibrated range, estimated.
- `Extrapolated` — outside the calibrated range (0.2–2.0 mm).
- `Heuristic` — a workshop rule, not a measurement.
- `Unavailable` — the app cannot say.

A feature stays `Preview` until it is `ManufacturingValidated`, and only a
`Measured` or `Interpolated` prediction can support that label.
