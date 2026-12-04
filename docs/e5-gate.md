# E5 gate — product family generators

Status: **PASS**

## Implemented

- `product.generate` command for `ring`, `pendant`, `cuff`
- deterministic generators in `src/products/generators.ts`:
  - ring: centreline radius `(finger + wire) / 2`
  - pendant: rounded rectangle body + circular bail
  - cuff: open arc from wrist circumference with gap angle
- each product creates a sketch, a strand bound to an optional material batch, and optionally an MDF/peg jig
- command-line forms with key/value params:
  - `ring finger=17 wire=0.8 name=Band jig=true material=mat_...`
  - `pendant width=30 height=40 bail=6 corner=5 wire=0.8`
  - `cuff wrist=60 wire=1.0 gapDeg=45 jig=true`
- toolbar quick buttons: Ring / Pendant / Cuff / Weave

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 21 passed (21), Tests 65 passed (65)
npm run build      -> ✓ built in 55.03s
```

Key tests: `tests/e5_products.test.ts`.
