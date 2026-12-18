# Weave maker experience: from a drawn shape to a woven shape

**Date:** 2026-12-17  
**Scope:** read-only audit of the shipped Electron UI in `dist/index.html`; no product source was changed.  
**Reproduction driver:** `scripts/ui-smoke/weave-repro.cjs`  
**Result:** the real Electron journey completes, but the selected-shape path produces a boundary bundle that is hard to interpret in 2D and does not behave like a surface that follows the drawn shape.

## 1. Maker-facing weave UI inventory

| Entry point | Maker-visible flow | Implementation |
|---|---|---|
| Right inspector → **Weave** | The Weave tab is always reachable, even before a weave exists. **New weave** exposes Technique, the technique-specific controls, a plan preview, and a **Create …** action. | `src/app/App.tsx:1239-1263`; `src/app/panels/weavePanel.tsx:852-1091`; `src/app/panels/weavePanel.tsx:2006-2014` |
| Weave panel → **Woven shape** | Technique can be **Woven shape**. Shape can be circle, rectangle, polygon, star, or **the curves you drew**. Defaults are 8 base wires, 6 stations, Base Ø 1 mm, Weave Ø 0.8 mm, threading mode. | `src/app/panels/weavePanel.tsx:876-888`; `src/app/panels/weavePanel.tsx:948-997`; `src/app/panels/weavePanel.tsx:1081-1090` |
| Create menu → **Weave…** | Opens a standalone **Create weave** dialog, but it always creates a flat panel weave: width, height, base wires, picks, wire diameters, and pattern. It has no drawn-shape option. | `src/app/App.tsx:617-640`; `src/app/dialogs/WeaveDialog.tsx:8-48` |
| Guide → **Convert to woven object** | A separate path for selected closed curves. The dialog offers name, base wires, stations, wire diameter, and pattern, then says the selected curves become the master outline. | `src/app/helpContent.ts:65-69`; `src/app/dialogs/ProjectDialogs.tsx:172-230` |
| Assistant | The maker can ask for **Create a weave**, **Convert curves into a weave**, **Change a weave value**, **Edit weave geometry by hand**, and **Adjust the woven shape**. The assistant presents an approval action rather than raw command syntax. | `src/ai/tools.ts:41-105`; `src/app/actionPresentation.ts:75-85` |
| Created weave inspector | Interlacement grid; station strip; **Edit contents in 3D**; placement; 3D wire editing; shape parameters; per-base-wire loop/wave/drawn-curve actions; physical-test workflow; cut list, assembly, and checks. | `src/app/panels/weavePanel.tsx:1093-1186`; `src/app/panels/weavePanel.tsx:1187-1315`; `src/app/panels/weavePanel.tsx:1470-1579`; `src/app/panels/weavePanel.tsx:1804-1999` |
| Canvas / 3D | The 2D canvas can select and toggle shape stations. **3D** opens the real 3D viewport; **Edit contents in 3D** lets the maker edit individual strands. | `src/app/SketchView.tsx:1144-1185`; `src/app/App.tsx:1055-1056`; `src/app/App.tsx:1202-1230`; `src/app/panels/weavePanel.tsx:1137-1153` |

Two materially different shape workflows coexist:

- The discoverable Weave-panel path creates `weave.generate` with `technique: shape` and an outline snapshot (`src/app/panels/weavePanel.tsx:513-535`).
- The Guide path creates `weave.convert`: it canonicalizes the selected contour, embeds a master sketch, and stores smart-object semantics (`src/document/commands.ts:2573-2642`).

## 2. Reproduction

### Command

```powershell
node scripts\ui-smoke\weave-repro.cjs
```

The script launches the production Electron renderer over CDP with an isolated `KOKO_USER_DATA` profile, uses the existing `dist/index.html`, and copies its screenshots from a temporary run directory into `.kilo/evidence/weave-repro/`. No build or test suite was run.

### Maker steps reproduced

1. **File → New project…** → create `Weave Reproduction`.
2. **Create → Sketch…** → create `Weave outline`.
3. **Create → Rectangle…** → centre `(0, 0)`, width `40 mm`, height `30 mm`, then **Add rect**.
4. **Edit → Select all** → select the four rectangle segments.
5. Open the right **Weave** tab.
6. Set Technique to **Woven shape** and Shape to **the curves you drew**.
7. Keep the observed defaults: 8 base wires, 6 stations, Base Ø 1 mm, Weave Ø 0.8 mm, **threading — inside and outside**.
8. Click **Create woven shape**.
9. Inspect the 2D canvas, Design health finding, 3D viewport, and **Edit contents in 3D**.

### Observed outcome

- The saved recipe contains the four selected rectangle segments in traversal order, a 140 mm perimeter, `technique: shape`, `shapeMode: threading`, and `followSketch: false`.
- The 2D canvas shows the original outline and 6 station dots. It renders 0 crossing markers and no woven strands.
- The 3D viewport renders the real result: eight rectangular boundary-hoop/base-wire paths and six binding/weaving-wire routes around the stack. The result reads as a comb-like bundle rather than a shape-filling woven surface.
- Design health reports **“Woven panel is not verified”**, with predicted band width 21.14 mm, pack pitch 23.33 mm, and dive gap 1.88 mm. The Weave panel’s geometry Checks section simultaneously says **“No problems found.”**

### Screenshot index

| File | What it proves |
|---|---|
| `.kilo/evidence/weave-repro/01-project-and-sketch.png` | Clean project and sketch before geometry. |
| `.kilo/evidence/weave-repro/02-rectangle-created.png` | Four 40 × 30 mm rectangle segments exist in the design tree and 2D canvas. |
| `.kilo/evidence/weave-repro/03-rectangle-selected.png` | All four drawn segments are selected. |
| `.kilo/evidence/weave-repro/04-woven-shape-configured.png` | Woven shape + “the curves you drew” + the observed defaults. |
| `.kilo/evidence/weave-repro/05-woven-shape-created-2d.png` | Created Woven shape; Design health says 1 warning; the 2D result is visually sparse. |
| `.kilo/evidence/weave-repro/06-design-health-finding.png` | Exact “Woven panel is not verified” message and predicted dimensions. |
| `.kilo/evidence/weave-repro/07-woven-shape-2d-detail.png` | 2D state: 6 stations, 0 crossing markers, Checks = “No problems found.” |
| `.kilo/evidence/weave-repro/08-woven-shape-3d.png` | Real 3D result: stacked rectangular hoops and binding wires. |
| `.kilo/evidence/weave-repro/09-woven-shape-contents-3d.png` | Individual weave contents remain visible in 3D edit mode. |
| `.kilo/evidence/weave-repro/10-final-weave-state.png` | Final saved app state. |

Machine-readable run record: `.kilo/evidence/weave-repro/weave-repro-2026-12-17T19-24-08-327Z.json` (`status: passed`).

## 3. Ranked “messy” observations and causes

1. **P0 — 2D does not show the weave the maker just made.** The canvas draws weft strands only when there are no crossings, and crossing markers only when there are no stations. A shape weave has both, so the 2D branch renders neither; only the source outline and station dots remain. Cause: `src/app/SketchView.tsx:1144-1185`. Measured result: 6 stations, 0 crossings, no visible weave strands.
2. **P0 — “the base wires are bent into them” actually means copies of the boundary, not wires filling the drawn shape.** In threading mode every base wire is the same outline lifted to another Z level. The result follows the contour only; the enclosed 40 × 30 mm area is empty. Cause: `src/features/weave/engine/geometry/shapeWeave.ts:274-303`; maker wording at `src/app/panels/weavePanel.tsx:973-977`.
3. **P0 — the weave does not continue following edits to the drawing by default.** The panel route stores a copied outline and creates the weave with `followSketch: false`. “Follow the sketch” is an off-by-default secondary checkbox. Cause: `src/app/panels/weavePanel.tsx:513-535`; `src/app/panels/weavePanel.tsx:1534-1542`.
4. **P1 — the obvious entry point and the smart-object entry point have different geometry semantics.** The Weave-panel selection path uses raw `outlineFromCurves`; the Guide conversion path canonicalizes the contour and embeds an editable master sketch. A maker can reasonably choose the visible path and miss the intended path. Causes: `src/app/panels/weavePanel.tsx:254-263`; `src/app/shapeOutline.ts:78-85`; `src/document/commands.ts:2580-2642`.
5. **P1 — malformed selections can be silently bridged.** The panel route does not canonicalize or validate closure. The engine samples the outline as closed and implicitly joins the final point to the first, so a gap or wrong selection order can become an invisible straight segment rather than a maker-facing error. Cause: `src/features/weave/engine/geometry/outline.ts:119-155`; contrast with canonical conversion at `src/document/commands.ts:2580-2584`.
6. **P1 — the default parameters make a visually dense bundle.** Eight identical hoops are stacked at the clearance-derived pitch, then bound at only six perimeter stations. The health numbers quantify the resulting 21.14 mm band and 23.33 mm pack pitch. Causes: `src/features/weave/engine/geometry/shapeWeave.ts:186-219`; `src/features/weave/engine/geometry/shapeWeave.ts:274-303`; `src/features/weave/engine/geometry/shapeWeave.ts:313-415`.
7. **P1 — “not verified” and “No problems found” appear together without explaining the different scopes.** Geometry diagnostics pass, while physical verification is still pending. The maker gets a red Design-health warning beside a green Checks result, but neither location explains that one is geometric validity and the other is bench evidence. Causes: `src/app/panels/weavePanel.tsx:1963-1965`; `src/app/panels/weavePanel.tsx:1804-1816`; evidence in screenshot 06.
8. **P2 — the shape workflow is split across three surfaces.** Create → Weave creates only a flat panel; the shape option is buried in the right-panel Technique selector; the canonical smart-object conversion is tucked into the Guide. Cause: `src/app/App.tsx:617-640`; `src/app/helpContent.ts:65-69`; `src/app/panels/weavePanel.tsx:876-888`.
9. **P2 — parameter names overstate what is controlled.** “Base wires” means hoop copies/stack depth, not wires spanning the enclosed area. “Stations” means perimeter binding locations, not rows across a surface. Cause: `src/app/panels/weavePanel.tsx:979-997`; `src/app/panels/weavePanel.tsx:1472-1488`.

## 4. Gap against “the weave follows the shape of what was drawn”

The current implementation satisfies only a narrow reading of the intent: each base wire traces the selected **outline** once. It does not make a woven surface that occupies or follows the drawn shape’s area. It also does not keep that outline live after an edit unless the maker changes the recipe and rebuilds.

The strongest promise is in the Guide text: selected closed curves become the master outline of a woven smart object that can be warped, pulled, and reshaped while the weave updates (`src/app/helpContent.ts:65-69`). The Weave-panel route selected in this reproduction does not use that smart-object conversion path, does not canonicalize the selection, and starts with `followSketch: false`. The result therefore follows the shape only at the instant of creation and only around its perimeter.

## 5. Concrete changes a maker needs

1. **Unify shape creation.** Make “Woven shape from selected curves” the single shape workflow: route the selection through canonical contour validation and the smart-object conversion used by the Guide. Preserve source-curve provenance and default `followSketch` to on. Surface gaps, multiple loops, and self-intersections before creation instead of silently joining them.
2. **Render the actual shape weave in 2D.** Project and draw the solved base/weft paths for shape weaves, not only panel crossings and wefts. Add a clear 2D/3D distinction or an “outline only / full weave” toggle so the 2D editor cannot imply that nothing was created.
3. **Make the product semantics explicit.** Either add a true **fill shape** mode that distributes base wires across the enclosed region and binds rows/columns, or rename the current mode to **edge bundle / perimeter hoops**. “Woven shape” should not imply a shape-filling surface when the engine creates only stacked contour copies.
4. **Improve defaults and preview.** Auto-size station count and stack depth from perimeter, wire diameter, and clearance; explain the resulting band width and pack pitch before creation; provide small 2D/3D previews of threading versus crossing so the maker can choose a comprehensible construction rather than discovering a dense comb in 3D.
5. **Separate health states.** Show **Geometry: valid** and **Physical test: pending** as distinct statuses, and keep them consistent between Design health and the Weave Checks section. Rename “Base wires” to “Hoops / stack depth” in edge-bundle mode and “Stations” to “Perimeter bindings.”

## Explicitly unobservable / not exercised

- Physical makeability, wire kinking, springback, material behavior, and bench fit cannot be established from the Electron render.
- The screenshot journey exercised the Weave-panel selected-shape path. The Guide **Convert to Woven Object** path and the alternative **crossing — over and under** mode were inspected in source but not run as separate screenshot scenarios.
- The audit cannot determine from code alone whether “follows the shape” means tracing its contour or filling its enclosed area; the findings above cover both readings.
