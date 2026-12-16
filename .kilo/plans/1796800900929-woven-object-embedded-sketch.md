# Woven objects with embedded editable sketches

## Goal

Turn a valid selected sketch contour—initially a rectangle’s four curves—into one first-class woven object. The selected curves leave the parent scene and become the object’s embedded master sketch. The woven object owns separate **Weave** and **Sketch** settings, supports non-destructive warp presets, and optionally gives individual base wires independent sketches whose geometry participates in a fresh weave solve.

## Decisions

- **Conversion embeds, not links or duplicates.** The main scene shows the woven object, not the original selected curves. Undo restores the original selection geometry in one step.
- The master source must resolve to **one closed, non-self-intersecting contour**. Join ordered or unordered curve endpoints in either direction within modelling tolerance. Reject gaps, disconnected loops, mixed sketches, and unsupported mixed selections rather than silently adding connector lines.
- **Master + per-wire overrides:** master edits rebuild all dependent base wires, stations, and weaving wires. A base-wire override is independent of later master edits until reset.
- Per-wire sketches may be **open or closed**. Open paths map stations from start to end; closed paths map around their stored seam.
- **Weave zones are fixed stations** around the master outline. Disabling a station leaves a bare location; remaining stations do not redistribute. Pattern rows stay attached to their original station indices.
- Editing a base wire must **regenerate and validate affected weaving wires**, not leave wefts on the old master outline.
- First warp scope is **existing nodes/tools + non-destructive presets**: Arc/Bulge, Wave, Twist, horizontal/vertical bend controls, enable/remove/reorder/reset. Freeform mesh warp and interior area-mask weaving are out of scope.
- **Weave + Sketch tabs** on a selected woven object. Edit Sketch enters an isolated 2D workspace. The existing 3D contents editor remains a separate mode.
- Invalid committed edits retain the previous valid document and geometry and show the reason. Do not save invalid source data beside stale exportable strands.
- Existing saved shape weaves retain their current redistribution and post-solve-edit behavior.

## Current code to reuse

- Selection/curve editing: `src/app/SketchView.tsx`, `src/app/store.ts`, `src/app/App.tsx`, `src/app/CurveInspector.tsx`.
- Conversion bridge: `src/app/shapeOutline.ts`; selected rectangles are four independent line curves.
- Object/document model: `src/domain/objects.ts`, `src/document/commands.ts`, `src/document/store.ts`.
- Shape solver and paths: `src/features/weave/engine/geometry/{shapeWeave,outline,path3d,strandEdit}.ts`.
- Recipe, stable strand keys, overrides: `src/features/weave/engine/recipe.ts`.
- Existing weave UI and 3D smart-object mode: `src/app/panels/weavePanel.tsx`, `src/app/Viewport3D.tsx`.
- Provider boundary: `src/features/weave/provider.ts`, `src/features/weave/coreProvider.ts`, `buildWeaveV2` in `commands.ts`. Project/sketch resolution must stay outside the engine/provider.

## Implementation tasks

### 1. Canonicalize and validate the selected contour

Extend `src/app/shapeOutline.ts` with a selection resolver/canonicalizer that:

- Resolves directly selected curves from one sketch; optionally expands one selected group only when all leaf members are eligible curves from that same sketch.
- Rejects components, mixed sketches, multiple contours, gaps beyond tolerance, zero-length geometry, and self-intersections with actionable messages.
- Reorders and reverses line/arc/cubic curves as needed without changing their visible shape.
- Records a stable seam curve/endpoint and winding so station 0 and inside/outside do not jump after later edits.
- Keeps unwarped lines/arcs/cubics editable in the sketch; only the engine-facing resolved outline flattens cubics or warped geometry adaptively.

Add pure tests before UI integration, including a rectangle whose edges are unordered and reversed.

### 2. Add embedded-sketch document data

Add optional, versioned data to `WeaveObject`, for example `sketchContents`, containing:

- Master `sketchId`, ordered `curveIds`, seam/winding, and master warp stack.
- Per-stable-base-key (`base:<recipeEnd>`) override records with `sketchId`, curve/seam/open-closed metadata, and warp stack.

Add an optional `weaveOwner` back-reference to `SketchObject` (`master` or `base`, weave ID, and base key). Store embedded sketches in `project.objects` so existing curve commands can edit them, but exclude them from top-level `project.objectIds` and do not create ordinary sketch features for them. Resolve them explicitly when their edit context is open.

Keep derived snapshots in the existing provider payload:

- Master resolved outline in `recipe.params.outline`.
- Per-base resolved XY paths in `overrides.wirePaths`, keyed by stable base key.
- A new optional `recipe.params.shapeSemanticsVersion: 2` selects fixed stations and pre-weft base edits. Absent means legacy behavior.

Preserve `sketchContents` across provider rebuilds in `buildWeaveV2`, just as placement is preserved. Deleting a weave deletes its owned sketches. Overrides for temporarily inactive/removed base keys remain dormant and are not exported; they become active again if that stable key returns.

Audit `Object.values(project.objects)` consumers—especially `src/jig/cutList.ts`, `src/jig/jigGenerator.ts`, clipboard/library/dialog code—to ensure embedded sketches are not counted as independent parent-scene wires. Exports and cut lists must contain only the final woven strands, not a duplicate master sketch.

### 3. Make conversion one atomic command

Add `weave.convert` to `src/document/commands.ts` with deterministic weave/feature/embedded-sketch IDs and initial weave settings using the existing shape-panel defaults.

In one applied command:

1. Validate and canonicalize the selection.
2. Move the selected curve records into a new embedded master `SketchObject`, preserving curve IDs.
3. Remove those curves from the source sketch. If curves remain, leave the source sketch intact; otherwise remove its top-level object/feature safely.
4. Remove converted curve IDs from groups and remove any group left empty. Initially reject conversion when strands, relations, or other unsupported external dependencies reference the moving curves rather than breaking those references.
5. Create the version-2-semantics `WeaveObject`, resolved outline snapshot, recipe, solved strands, and weave feature.

The source sketch is always live inside the smart object; the old external **Follow the sketch** option is not used for embedded masters. Keep the existing parametric shape generation and legacy external-sketch behavior unchanged.

### 4. Rebuild embedded owners after sketch/warp edits

Add a document-layer resolver that converts an embedded `SketchObject` plus its warp stack into the master outline or per-base `Path3D`, then calls the existing provider rebuild path.

After every geometry-mutating command targeting an owned sketch, update its snapshot and rebuild its parent weave **within the same command**. Cover all existing node, pen, freehand, shape, transform, split/knife, offset/fillet, array, paste, add, and remove paths rather than only `curve.setSegments`. Visibility, underlay, selection, and edit-context changes must not alter weave geometry.

Add focused commands for:

- Replacing the ordered/enabled master or per-base warp stack.
- Creating a per-base sketch override from that base’s current evaluated shape.
- Resetting/removing a per-base override and its owned sketch.

Node edits modify unwarped source curves. Warp presets evaluate afterward in stored order. Creating a per-base override captures the current evaluated base shape; later master edits no longer propagate to it. Stack/nesting Z placement remains weave-controlled and is applied by the solver, not baked into the 2D sketch.

Because `dispatch` appends a command only after `applyCommand` succeeds, structural/fatal solve failures must throw before committing. The prior project, source sketch, strands, exports, and command log then remain byte-identical. Surface the thrown diagnostic in the status bar/Sketch tab; an invalid interactive draft may remain UI-only.

### 5. Implement deterministic 2D warp evaluation

Add a pure warp module and serializable operation types. Evaluate source geometry → ordered warp operations → adaptive `ShapeSegment.poly` output only where warping requires it. Preserve finite coordinates, seam, winding, and deterministic sampling; enforce reasonable sampling caps using the project’s existing curve-sampling philosophy.

Initial operations:

- Arc/Bulge with horizontal/vertical bend.
- Wave with amplitude, wavelength/span, phase, and axis.
- Twist with angle and pivot.

Do not bake warp results into node-editable source curves. Reset restores the unwarped sketch without deleting node edits.

### 6. Split shape solving into base and weft stages

For `shapeSemanticsVersion: 2` only, refactor `shapeWeave.ts`/`recipe.ts` into these stages:

1. Build the effective interlacement and stable base-key layout using `matrixWithOverrides`, `strandKeyMap`, and `strandKeyForRef`.
2. Resolve default base paths from the master outline.
3. Resolve per-base sketch replacements and warp results, then apply base-targeted 3D move/pull edits. Fix new-semantics override lookup to use stable keys, not solved numeric indices.
4. Generate every station at fixed normalized master position `u = (station + 0.5) / recipe.params.pickCount`. `stationOff` suppresses only weft emission. Keep `stationPitchMm = masterLength / pickCount`, original matrix rows, and stable `weft:<station>` identities.
5. Evaluate each final base path at the same normalized station parameter. Add `pathFrameAt` beside `pathPointAt`, returning point, tangent, and a consistently transported contact normal. Closed paths use stored seam/winding; open paths use start-to-end parameterization and a stored/transported normal to prevent side flips.
6. Generate contacts from the actual edited base frames and `contactOffset`. Reuse `laneTransition` where its planar assumptions hold; use a deterministic tangent-continuous connector (for example sampled cubic Hermite segments) for arbitrary independent frames.
7. Apply weft-targeted hand edits and additions after weft generation.

Legacy recipes must continue through the current solver/order so existing replay tests and station-redistribution tests remain valid.

### 7. Validate actual edited geometry

Reuse clearance/bend/matrix helpers and add deterministic checks for:

- Invalid/nonfinite/degenerate paths and frames.
- Master contour openness, self-intersection, seam/winding changes.
- Missing or ambiguous contacts.
- Unintended base/base, base/weft, and weft/weft clearance violations.
- Discontinuities and actual bend radius below the hard limit; retain warnings below the comfortable/target limits.

Use bounded adaptive samples and a broad-phase/spatial index where pairwise checks would otherwise become quadratic on dense paths. Fatal failures reject the edit as described above; warnings may commit. Geometry remains `Preview` until physical validation, but a successfully re-solved hand-shaped wire should no longer receive the old blanket “solver no longer guarantees geometry” message when actual checks have run.

### 8. Build the smart-object UI

In `weavePanel.tsx` and `App.tsx`:

- Add **Convert to Woven Object** to valid curve-selection actions in the Inspector and make it the selection-based path in the Weave tab. Preallocate the weave ID, dispatch `weave.convert`, clear curve selection, select the new weave, and open its Weave settings. Invalid/empty selections show a real error instead of silently doing nothing or previewing a fallback circle.
- For a selected converted object, provide **Weave** and **Sketch** tabs. Weave owns pattern, fixed zones/stations, base count, diameters, stack/nest spacing, and mode. Sketch owns Master/Base Wire target selection, override create/reset, warp stack, and **Edit Sketch**.
- Add a UI-only edit-context discriminated union in `store.ts` for 3D strand contents versus 2D embedded-sketch editing. Make modes mutually exclusive and preserve/restore the previous active sketch, selection, view mode, tool, and relevant view state on exit.
- When editing a sketch, pass only that embedded sketch’s curves to `SketchView`, with an optional non-pickable ghost of the solved weave. Reuse pen, direct anchors/handles, shapes, transforms, and `CurveInspector`; do not build a second node editor.
- Entering/leaving Edit Sketch creates no document command. Geometry commands commit once per completed gesture and rebuild the parent automatically.
- For new-semantics objects in 2D, make ordinary selection select the whole weave and use the station/zone interaction for zone edits; do not emit unsupported panel-only base/crossing drags. Double-click may open Edit Sketch. Keep legacy interaction behavior unchanged.

## Compatibility and failure behavior

- Keep `wireworks.project/0.1`; all new object/recipe fields are optional.
- No migration is required: absent `shapeSemanticsVersion` and `sketchContents` mean current behavior.
- Provider implementations continue receiving plain recipe/override geometry, never `Project` or `SketchObject` references.
- Failed edits keep both the last valid source and last valid solved strands, avoiding misleading exports.
- Removing/resetting overrides, changing base counts, undo/redo, save/load, and provider rebuilds must preserve stable identities and never duplicate embedded source wires in manufacturing outputs.
- Out of scope for this implementation: mesh warp, interior painted weave masks, multiple master contours, and converting externally dependent curves without first removing those dependencies.

## Validation

Add focused tests, then run the complete suite/typecheck/build:

1. **Contour tests:** unordered/reversed rectangle; arcs/cubics; gaps, self-intersections, mixed sketches/groups, and multiple loops.
2. **Conversion/document tests:** selected curves disappear from parent scene; subset versus whole-sketch conversion; one undo restores everything; new weave is selected; serialization/replay is byte-equivalent; owned sketches are removed with the weave.
3. **Master editing:** node/pen/transform edits rebuild all wires immediately; warp order/reset is non-destructive; seam and winding remain stable.
4. **Zone tests:** disabling station 0 leaves station 1 at `1.5L/N`, pitch `L/N`, its original matrix row, and `weft:1` identity. Add/range-paint zones without redistribution.
5. **Per-wire solving:** closed and open overrides; regenerated weft contacts on the edited path; flipped cells keep their side; unaffected bases remain unchanged; reset returns to master.
6. **Identity/settings:** remove an earlier base and prove later `base:<n>` sketch/warp/3D overrides do not jump; added bases inherit master; dormant overrides do not export.
7. **Failure atomicity:** invalid open master, disconnected paths, degenerate frames, collisions, and impossible bends throw without changing project or command count; a later valid edit succeeds.
8. **Legacy compatibility:** retain existing `weave-v5` redistribution/post-solve assertions for recipes without the new semantics flag and run all smart-object/provider tests.
9. **UI tests:** both conversion entry points, Weave/Sketch tabs, master/base target switching, warp commands, isolated 2D editing, mode enter/exit restoration, and visible errors.
10. **Output tests:** final edited lengths drive cut lists; SVG/DXF/STEP/interchange export only placed final weave geometry; embedded source sketches are excluded.

Implementation-capable agent verification commands: focused Vitest files first, then `npm test`, `npm run typecheck`, and `npm run build`.
