# Golden projects

These are the minimum regression projects. Each must save, reopen, regenerate deterministically and export without geometry loss.

## G01 — NURBS sketch and sweep

A closed NURBS profile swept along a planar B-spline path. Verifies curve evaluation, arc length, sweep and solid round trip.

## G02 — Freeform mirrored earring pair

A user-designed earring with no prescribed template, mirrored to a pair with independent overrides. Verifies parametric linkage, mirroring, mass estimate and feature propagation.

## G03 — Calibrated ring

A ring resized across several finger sizes. Verifies finger-size parameters, circumference math, springback compensation placeholders and cut-length regeneration.

## G04 — Pendant with wrapped bail

Frame, wrapped bail and optional bead/resin boundary. Verifies assembly dependency and operation ordering.

## G05 — Woven cuff

A wire-wrapped weave mapped to a curved support. Verifies crossings, collision, strand allocation and assembly sequence.

## G06 — Multi-operation MDF jig

A generated 6 mm peg/12 mm MDF jig with a 1:1 PDF. Verifies peg schedule, drill coordinates, operation order, release order and print-scale markers.

## Acceptance measurements

- deterministic regeneration: identical geometry hashes after reopen;
- arc length against analytic circle/line references;
- STEP AP242 round trip within modelling tolerance;
- PDF template: 100 mm verification bar measures within declared print tolerance after physical print;
- physical parts: measured result must fall inside project fabrication tolerance and recorded calibration uncertainty before ManufacturingValidated status.