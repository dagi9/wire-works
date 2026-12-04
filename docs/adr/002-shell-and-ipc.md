# ADR-002 — Shell and typed command boundary

## Status
Accepted for E0.

## Decision
The production UI is a TypeScript/React web application. Desktop packaging will be added behind the same UI, with Tauri preferred and Electron as fallback. Long geometry and solver work runs in a worker; the UI communicates only through typed commands and result messages.

## Consequences
Positive:
- fast UI iteration;
- testable commands without native UI;
- future native shell does not require rewriting the interface.

Negative:
- worker serialization must be designed early;
- WASM kernel memory and cancellation need explicit management.

## Acceptance
- every mutation is a serialisable command;
- commands can be replayed deterministically;
- long jobs expose progress and cancellation;
- no solver result blocks pointer input.