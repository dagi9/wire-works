# Builder 2 — Electron maker journey

## Verdict

**PASS — Route A (real Electron window via Chrome DevTools Protocol), Wave 5 legibility fix verified.**

The hardened driver now proves that the edited numeric value is rendered in a non-zero box, uses an opaque colour and opacity, is not clipped by the input box, and fits its measured text width. The new screenshots visibly show `-8.75` after editing and after a real renderer reload.

A maker-visible defect was exposed by Researcher 1 and fixed in Builder 2-owned CSS. No TSX patch request was required.

## Wave 5 correction

The original Wave 4 report overstated the numeric-edit result. It proved that `input.value`, the persisted document, and the exported document contained `-8.75`; it did **not** prove that the value was legible in the real Electron window.

The original screenshots showed visually blank coordinate inputs. The driver now fails when the rendered value is blank, transparent, zero-sized, or clipped.

## Root cause and fix

### Root cause

`CurveInspector` renders coordinates through `NumberField` (`src/app/CurveInspector.tsx:53-83`, `src/app/CurveInspector.tsx:162-175`). The former inspector CSS in `src/app/styles/components.css` used a two-column outer grid, a fixed 78 px label, and a flex input that received only the remaining width.

At the real 322 px inspector width, the hardened pre-fix probe measured:

```text
value:             -8.75
input box:         27.09 px wide
client width:      25 px
usable text width: 7 px
measured text:     29.04 px
scroll width:      54 px
colour/opacity:    opaque
```

The value and persisted state were correct, but the input collapsed to 7 px of usable text space and clipped the coordinate. This was a CSS layout/width defect, not a React value-rendering or document-state defect.

Pre-fix failure evidence:

- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-29-05-656Z.json`

### Fix

`src/app/styles/components.css:219-267` now:

- Uses `repeat(auto-fit, minmax(8.25rem, 1fr))` so the grid collapses to one column when the inspector is narrower.
- Uses a three-track numeric field: flexible label, `minmax(4.5rem, 1fr)` input, and non-shrinking unit.
- Gives the input a 4.5 rem (72 px) minimum width, semantic `var(--color-text)` colour, and opacity 1.
- Truncates only long labels with an ellipsis; the accessible label remains unchanged.
- Removes the native number spinner so it cannot consume the value's text space.

No `CurveInspector.tsx`, `ComponentInspector.tsx`, schema, command, or envelope change was made. No Builder 1 patch request was necessary.

## Driver hardening

`scripts/ui-smoke/electron-journey.cjs:194-252` adds `fieldLegibility(label)`. The edit and reload legs fail unless all of these hold:

- The input has a non-zero rendered rectangle, client box, and non-empty value.
- Computed colour alpha and element opacity are both non-zero.
- `scrollWidth` does not exceed `clientWidth`.
- The value's measured text width and character count fit the usable content width.

The assertions run at `scripts/ui-smoke/electron-journey.cjs:542-548` and `scripts/ui-smoke/electron-journey.cjs:585-586`. The edit legibility step also emulates the app's 1040 px minimum window width and reruns the same assertion at the narrow inspector layout. The existing non-zero exit behaviour is retained.

## Commands and results

```text
> npx vitest run tests/koko-visual-foundation.test.ts tests/koko-shell-layout.test.ts --maxWorkers=2 --testTimeout=5000

Test Files  2 passed (2)
Tests       18 passed (18)
Duration    4.42s
```

```text
> npm run typecheck
> tsc --noEmit
```

Result: **PASS**, exit 0 with no diagnostics.

```text
> npm run build
> tsc --noEmit && vite build
✓ 1813 modules transformed.
✓ built in 1m 21s
```

Result: **PASS**. Only the existing large-chunk warning was emitted.

```text
> node scripts\ui-smoke\electron-journey.cjs
```

Result: **PASS**, exit 0 with no stdout. The step JSON is `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z.json` with `"status": "passed"` and every journey step marked `passed`.

Internal application launch performed by the driver:

```text
node_modules\electron\dist\electron.exe . --remote-debugging-port=9333 --remote-allow-origins=*
```

with an isolated `KOKO_USER_DATA` profile.

## Per-step evidence

| Step | Verdict | Observed evidence |
|---|---|---|
| Launch and CDP attach | PASS | Real Electron process started; production `dist/index.html` target found on port 9333. |
| Create named project | PASS | Header showed `Electron Journey Pendant`. |
| Material batch | PASS | `Journey Wire`, lot `LOT-2026-16`, copper, half-hard, 0.8 mm recorded. |
| Calibration set | PASS | Copper, bare surface, 0.2–2 mm coverage recorded. |
| Calibration fixture | PASS | `Journey mandrel set`, type `mandrel`, diameters 3/4/5 mm recorded. |
| Calibration measurement | PASS | Operator `Builder 2`, specimen `CAL-SPEC-1`, mandrel bend/unload method recorded. |
| Create pendant | PASS | `Journey Pendant` appeared in the design tree with nine generated curves; project name remained in the header. |
| Edit numeric curve field | PASS | `Start X` changed from `-10` to `-8.75`; the 322 px inspector input was 72 px wide with 52 px usable text space for 29.04 px of text, with no scroll or value clipping. At the app's 1040 px minimum window width, the single-column narrow layout gave the input 139 px usable text space; both assertions passed. |
| Save | PASS | Footer showed `Saved`, `Autosave on`, and the persisted command log. |
| Undo / redo | PASS | Serialized document before edit, after undo, and after redo matched exactly. |
| Real renderer reload | PASS | `Page.reload` restored the exact saved document; project name, six-command log, and visible `-8.75` returned. |
| Pre-result release attempt | PASS | Promotion was refused with: `ManufacturingValidated requires an accepted physical test result for the feature or its material batch`. |
| Physical specimen and result | PASS | Specimen recorded; explicit accepted decision produced the visible `Accepted` bench result. |
| Final release | PASS | Header badge rendered `ManufacturingValidated`; feature confidence in the exported payload matched. |
| Export project JSON | PASS | Captured payload contained project data, nine command envelopes, and the `ManufacturingValidated` feature/release command. |
| Raw command syntax | PASS | After every step, the visible renderer text was scanned for raw command identifiers; none was visible. |

## Regression guard

`tests/koko-visual-foundation.test.ts:147-159` now asserts that:

- The numeric grid uses a responsive `minmax(8.25rem, 1fr)` column.
- The numeric field reserves a `minmax(4.5rem, 1fr)` input track.
- The input has a 4.5 rem minimum width, semantic text colour, and opacity 1.
- The input does not use hidden/clip overflow or zero width.

The focused visual and shell suite passed 18/18.

## Evidence files

Step result:

- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z.json`

Exported project payload:

- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-export.json`

Screenshots (all between 91 KB and 171 KB):

- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-01-new-project.png`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-02-material-batch.png`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-03-pendant-created.png`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-04-curve-edited.png`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-04b-curve-edited-narrow.png`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-05-undo-redo.png`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-06-reload-recovered.png`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-07-release-refused.png`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-08-physical-result.png`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-09-manufacturing-validated.png`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-10-exported-json.png`
- `.kilo/evidence/builder-2-electron-journey-2026-12-16T06-41-58-497Z-11-final.png`

## Limitations

- The native OS download was not asserted. The renderer intercepted `URL.createObjectURL`, captured the JSON blob, and observed the requested filename; anchor download navigation was suppressed so the audited payload is deterministic.
- CDP dispatched DOM `click()` events inside the real Electron renderer. This exercises the real window, menus, dialogs, React handlers, persistence, and rendering, but is not an OS-level pointer-coordinate test.
- Exact state equality used the application's persisted serialized document (`wireworks.autosave.v1`) and the same document payload produced by project JSON export.
- The run used the unpackaged development tree. The auto-updater path and installed updater shell were not exercised.
- Route B was not needed and therefore was not used.
