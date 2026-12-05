# E6 gate â€” wire-wrapped weave generator core

Status: **PASS for the 2D weave core**

## Implemented

- `weave.generate` command and `WeaveObject`
- `src/features/weave/engine/weaveGenerator.ts`:
  - warp/weft crossing grid with explicit coordinates
  - `plain` and `twill2` over/under patterns
  - collision rejection when crossing spacing < wire diameter
  - deterministic crossing ids and replay
- command line: `weave width=40 height=20 warp=8 weft=6 wire=0.8 pattern=twill2 name=Sample`

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 21 passed (21), Tests 65 passed (65)
```

Key tests: `tests/e6_weave.test.ts`.

## Boundary

Mapping the weave onto a curved cuff support and full strand allocation for production weaving remain later; the crossing/over-under/collision core is in place.
