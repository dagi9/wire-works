# ADR-001 — Geometry kernel boundary

## Status
Accepted for E0; implementation begins in E1.

## Decision
Use OpenCASCADE as the B-rep/NURBS geometry engine, isolated behind a TypeScript `GeometryKernel` interface. Because no native Windows C++ toolchain is currently installed in this environment, the first spike uses the WASM build `opencascade.js`; the interface must allow replacement by a native OCCT service without changing UI or document code.

## Consequences
Positive:
- industry-standard STEP/B-rep capability;
- UI remains independent of kernel implementation;
- native acceleration remains possible later.

Negative:
- WASM has startup and memory costs;
- kernel APIs must be wrapped carefully to avoid leaking OCCT object lifetimes.

## Acceptance
- analytic curve/surface tests;
- STEP AP242 round trip;
- sweep and Boolean smoke tests;
- kernel interface prevents direct OCCT types from reaching UI state.