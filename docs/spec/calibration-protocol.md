# Bench calibration protocol

No prediction is ManufacturingValidated without traceable measured data.

## Material batch record

Required fields:

- supplier, product name, purchase date;
- lot/batch;
- alloy;
- stated temper;
- bare or coated surface, with coating identified when known;
- measured diameter and ovality;
- measured mass per length;
- storage/age notes if relevant.

## Target scope

Copper range 0.2–2.0 mm, bare and coated. Coverage is batch-specific. Anchor diameters should span the range; intermediate diameters are used as held-out validation.

## Test fixtures

1. Mandrel set with measured diameters.
2. Angle-bend fixture with reference angle.
3. Radius/angle measurement from physical references or calibrated photographs.
4. Ruler/caliper.
5. Spring/luggage scale for comparative force.
6. Optional later: load cell and displacement sensor.

## Test types

| Test | Records |
|---|---|
| Mandrel wrap/unload | Mandrel diameter, wire batch, wrap angle/turns, released radius, specimen count |
| Controlled bend/unload | Bend angle, released angle, forming force estimate, damage |
| Coil winding/release | Mandrel, pitch, turns, released coil diameter |
| Repeated bend | Cycles, hardening response, first visible damage |
| Pull-through | Guide radius, wire batch, comparative force, slip behaviour |
| Coated surface | Coating damage threshold observations |

## Data model

Every measurement stores:

- material batch id;
- fixture id;
- method;
- date;
- operator;
- specimen id;
- raw values;
- validity flag and rejection reason;
- calibration-set version.

## Prediction policy

- Direct measurement: high confidence within recorded conditions.
- Interpolation inside calibrated domain: estimate with interval.
- Extrapolation/outside domain: warning, never silent.
- Missing batch data: design allowed, fabrication predictions labelled estimate and require a test piece.