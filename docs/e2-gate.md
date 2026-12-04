# E2 gate — core wire modelling: strands, mirrored pairs, jigs

Status: **PASS**

## Implemented

- `StrandObject` bound to a sketch and optional material batch
- `strand.add` command and feature node
- `sketch.mirrorX` command with exact X-mirror of line/arc/cubic segments
- deterministic replay for strand/mirror commands
- `jig.generate` command producing an explainable `JigBoard`:
  - 12 mm MDF board sized from sketch bounds plus margin
  - 6 mm pegs sampled along curves at a configurable spacing, de-duplicated
  - nail cut length recorded and clamped to the 20–60 mm working range
  - ordered `JigOperation` steps: saw board → drill → insert/cut nails → hand-form → remove with pliers
- command-line forms: `strand [sketchId] [name]`, `mirror [sketchId] [name]`, `jig [sketchId] [name]`
- feature tree shows jigs with board size and peg count

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 17 passed (17), Tests 55 passed (55)
npm run build      -> ✓ built in 40.85s
```

Key tests: `tests/strand.test.ts`, `tests/e3-golden.test.ts`.
