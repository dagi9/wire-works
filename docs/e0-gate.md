# E0 gate — specification and engineering baseline

Status: **PASS**

## Scope completed

- old browser prototype isolated to `reference/prototype/`
- clean production package at repository root
- requirements traceability matrix
- object taxonomy, units/tolerance policy, golden projects
- bench calibration protocol and confidence-label policy
- versioned project schema
- ADRs for geometry-kernel boundary, shell/command IPC and command-based document model
- runnable TypeScript + Vitest baseline

## Gate commands

```powershell
powershell -ExecutionPolicy Bypass -Command "npm run typecheck; npm test"
```

## Observed result

```text
> wire-works-cad@0.1.0 typecheck
> tsc --noEmit

> wire-works-cad@0.1.0 test
> vitest run

Test Files  4 passed (4)
     Tests  14 passed (14)
```

## Defect found and fixed during the gate

`parseDocument` initially replayed commands on top of the already-mutated saved project, causing duplicate-parameter errors on reopen. It now rebuilds from a clean base document with the persisted identity and requires command replay to reproduce the saved final state exactly.

## E0 exit criteria

- [x] canonical mm/degree units with tests
- [x] separate modelling/fabrication/print tolerances with tests
- [x] stable object ids
- [x] versioned project schema and replay validation
- [x] confidence labels and material provenance policy
- [x] golden projects specified before UI work
- [x] OCCT isolated behind `GeometryKernel`
- [x] typed command boundary specified
- [x] prototype reference-only
- [x] `npm run typecheck` passes
- [x] `npm test` passes: 14/14
