# ADR-003 — Command-based parametric document

## Status
Accepted for E0.

## Decision
The document is a versioned JSON project plus a replayable command log. Features reference stable object ids. Regeneration derives geometry, meshes, predictions, jigs, BOM and instructions from the feature graph.

## Consequences
Positive:
- deterministic undo/redo and autosave;
- resizing propagates through dependent outputs;
- golden projects can be replayed exactly.

Negative:
- commands must be pure and validated;
- schema migrations need backward-compatibility tests.

## Acceptance
- save → close → reopen → regenerate produces identical derived values;
- command replay is deterministic;
- corrupted documents fail with a clear migration/error path;
- derived meshes are never treated as source geometry.