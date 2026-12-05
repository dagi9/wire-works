# E23 gate — Design intent (relations + live parameters)

Status: **PASS.** The relation model, the deterministic recompute pass, the live parameter bindings, the Relations panel, the command-line verbs and the guide entries are shipped. A stone now holds the truth: change it (or the parameter behind it) and the wire that wraps it is re-derived in the same dispatch.

## What shipped

- **Relation model** (`src/domain/relations.ts`): the `Relation` union (`wrapAround`, `tangentTo`, `concentricWith`, `symmetricTo`, `offsetFrom`, `lengthEquals`), `RelationStore`, `RelationSpec`, `RelationEntityRef` (`component` or `curve` + owning sketch), `relationEntityKey`, `validateRelation`, `relationCycle`, `wouldCreateCycle` and `orderRelations`. A relation is a plain JSON record — it survives a save/load round trip unchanged.
- **Recompute engine** (`src/domain/relations.ts`): `recomputeRelations(project): Project` is a pure pass: it evaluates the parameters, applies the bindings, derives every enabled relation in topological order (a driver is final before its dependents are derived) and writes the result back. It is idempotent, deterministic and touches nothing else — unrelated geometry is byte-identical after a recompute.
- **`wrapAround` as real wire** (`src/geometry/offsets.ts`): `offsetPolygonSegments` offsets a part outline by `wire radius + clearance` and returns *straights and fillet arcs* — four lines and four arcs for a rectangular stone, not a sampled polyline — so the frame stays editable and the bend radius is visible in the model. `offsetSegment` gives the same treatment to a single path. A bead without a traced outline is wrapped in one full-circle arc of `outer Ø / 2 + wire radius + clearance`.
- **The other five relations**: `tangentTo` translates the wire until it rests on the supporting line of the part (out of the stone when it crossed it, into contact when it was outside); `concentricWith` puts two parts on one centre; `symmetricTo` mirrors a path or a part across an axis; `offsetFrom` keeps a fixed distance between two paths; `lengthEquals` scales a path to the length of another.
- **Cycle and clash rejection** (E23-T1): a relation that drives itself is refused, a relation set that would form a cycle is refused with the cycle in the message (`Relation cycle rejected: component:a -> component:b -> component:a`), and a second relation that wants to drive the same target is refused. A relation whose driver or target is deleted goes with it (`relationsWithoutEntity`).
- **Live parameters** (E23-T4): `parameterRefs: Record<field, parameterName>` on a component (E21 `ComponentBase`) and on a relation. `applyParameterBindings` writes the evaluated parameter value into the bound field and validates the part afterwards, so a parameter that would make a stone impossible (`stoneWidth = -4`) is rejected with a clear message instead of producing a broken part. `src/math/expressions.ts` supplies the values.
- **Commands** (E23-T5): `relation.add`, `relation.remove`, `parameter.set`, `parameter.remove` — all with deterministic id seeding (`rel_…`, `par_…`). `applyCommand` wraps the reducer: a command that can change a driver (`RECOMPUTE_COMMANDS`) is followed by one recompute pass, so **one command moves a whole family**. The document schema stays `wireworks.project/0.1` — the relations record is additive.
- **Relations panel** (`src/app/RelationPanel.tsx`, `src/app/panels/relationPanel.tsx`): a registered inspector panel (invariant I13) that lists every relation with its driver and target, removes a relation, and offers the attach actions for the current selection: a part + a path → *Wrap* / *Tangent*, two parts → *Concentric* / *Mirror*, two paths → *Offset* / *Same length*. A wrap can be done in two clicks.
- **Parameter binding in the component inspector** (`src/app/ComponentInspector.tsx`): every dimension of a stone, bead, resin region or finding can be bound to a project parameter through a *Driven by* selector. The inspector of the selected part shows the binding, so the maker sees which value is the truth.
- **Command line** (`src/app/commandLine.ts`): `relation wrap|tangent|concentric|symmetric|offset|length|remove` and `param set|remove` (plus the existing `param name = expression`). Every verb is in the guide and parses under `parseCommandLine` (invariant: every advertised command parses).
- **Guide** (`src/app/helpContent.ts`): the recipe *Derive the wire from the part* (with the two relation commands) and the recipe *Drive a family from a parameter* (with `param set` / `param remove`), plus the tool entry *Relations (design intent)*.
- **Replay safety** (`src/document/store.ts`): the replay comparison is now key-order independent (`stableStringify`), and a document that was saved before the relations record existed is normalised to an empty record — old files still open.

## Scope completed

| Task | Status | Note |
|---|---|---|
| E23-T1 relation model | done | `src/domain/relations.ts` — union, store, validation, cycle detection, topological order |
| E23-T2 recompute engine | done | `recomputeRelations` — pure, deterministic, idempotent, unrelated geometry untouched |
| E23-T3 `wrapAround` | done | `src/geometry/offsets.ts` — offset of an outline as straights + fillet arcs; bead → full circle |
| E23-T4 parameter binding | done | `parameterRefs` on components and relations; `parameter.set` + recompute in one dispatch |
| E23-T5 commands | done | `relation.add`, `relation.remove`, `parameter.set`, `parameter.remove`; ids `rel_` / `par_`; recompute wrapper |
| E23-T6 relation UI | done | `src/app/RelationPanel.tsx` + registered panel, attach/remove, driven entities |
| E23-T7 tests | done | `tests/e23-relations.test.ts` (48) + `tests/e23-relations-ui.test.tsx` (13) |
| E23-T8 gate + docs | done | this file, `docs/roadmap.md`, `README.md`, traceability REQ-080…084 |

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 42 passed (42)  Tests 380 passed (380)
                       (was 40/319; +2 E23 files, +61 E23 tests)
npx vite build     -> ✓ built in 62.0s
```

New tests:

- `tests/e23-relations.test.ts` (48) — the model (serialisation, self-drive, unknown driver/target, wrong entity kinds, impossible numbers, unknown bindable field, cycle rejection, duplicate-target rejection, chains, cleanup with a removed entity, id resolution); the recompute engine (purity, idempotence, determinism, topological order, unrelated geometry untouched, stable entity keys); `wrapAround` (the frame size, editable straights and arcs, a closed frame, re-derivation when the stone grows, the bead circle, the golden G04 frame, the documented default); `tangentTo` (contact, no penetration, follows the stone); the other four relations (concentric, mirror, offset, equal length); the parameter bindings (a bound dimension, one dispatch that updates the field *and* the dependent geometry, a bound relation field, an invalid expression, an impossible bound value, a replayable document); the commands (id seeding, removal, cleanup with the component, replay equality, a legacy document without the relations record) and the command line (all relation verbs, the `param` verbs, an unknown verb, a wrap without a wire diameter).
- `tests/e23-relations-ui.test.tsx` (13) — the Relations panel (empty state, the offered actions, a wrap in two clicks, the list with driver and target, removal, the path relations, no spontaneous document change, the panel-registry registration, the dispatched command) and the parameter binding in the component inspector (the parameter list, the binding command).

Browser verification on the running production build (`vite preview`, Chrome, zero console errors):

- `sketch Earring` → `stone add 8 6 3 Amethyst` → `line -7 0 7 0`, select the stone and the line in the feature tree, then *Wrap wire around stone · Amethyst*: the status bar reports `OK: relation.add`, the feature tree grows the derived frame (`arc _rel_1`, `line _rel_2`, … `arc _rel_7`) and the Relations panel lists `Wrapped around · stone · Amethyst → Earring · line …`;
- the Design Health strip is **all clear** (`0 would block · 0 warnings · 0 info`) after the wrap — the derived frame does not run through the stone;
- changing the stone width in the inspector from 8 mm to 12 mm re-derives the frame in the same dispatch: the wire path grows from 12.8 mm to 16.8 mm wide and the strip stays all clear.

## Defects found and fixed during the gate

- **The first wrap cut into the stone.** The panel used the minimum bend radius (2.4 mm for half-hard 0.8 mm wire) as the corner radius but kept the gap at the 0.2 mm default, so the corner arcs cut 0.48 mm into the stone — five *wire runs through the stone* findings on a brand-new frame. A constant gap around a sharp corner needs the corner radius to be exactly the gap distance, so the gap is now widened until the corner bend is bendable (`offset distance = max(wire radius + clearance, minimum bend radius)`, and the corner radius follows the offset distance). Two regression tests hold it (`keeps the derived frame clear of the stone`, `keeps the frame clear of the stone after the stone grows`).
- **A tangent wire that crossed the stone stayed inside it.** The first implementation moved the wire towards the nearest outline point in six iterations, which walks a crossing wire *into* the part. The relation now decides first: a wire that crosses the part is pushed out along the outward normal of its own direction until it rests on the supporting line; a wire outside is pulled in until it touches.
- **A relation could drive its own driver.** The first validation only compared the kinds of the driver and the target. The entity keys are compared now, and `offsetFrom`/`lengthEquals` need two curves, `wrapAround`/`tangentTo` a part and a path.
- **The command line could not fill in the sketch of a curve.** `relation wrap cmp_stone crv_wire` carries bare ids. The command layer normalises the references against the project (`normalizeRelation`), so the document always stores the complete reference.

## Boundary

- Relations are **not** a constraint solver (D1). The driver holds the truth; the target follows it. The maker never edits derived geometry by hand.
- No auto-fix: the engine derives, the maker decides.
- The wrap gap is a workshop default and is labelled as such in the source; the bend radius comes from the shared mechanics layer (`minimumBendRadiusPrediction`), so the temper in use decides it.
- The makeability rules of E22 read the *derived* geometry, so a relation can clear or raise a finding — but the app still runs in advisory mode and never blocks.
- E24 (groups and named wire sections) will host relations on named sections; the relation model already carries an `enabled` flag for that.

## E23 exit criteria

- [x] A typed, serialisable relation model with a clear error for a cyclic set.
- [x] All six relation types derive real geometry (a wrap is straights and arcs, not a polyline).
- [x] A pure, deterministic, idempotent recompute pass that runs on the commands that can change a driver.
- [x] A parameter bound to a dimension moves the part *and* its dependent geometry in one dispatch.
- [x] A relation can be attached and removed from the current selection in the Relations panel.
- [x] Every advertised relation and parameter command parses under `parseCommandLine` and is in the guide.
- [x] `npm run typecheck`, `npm test` and the production build are green.
- [x] A document replays to exactly the same project, and a document from before the relations record still opens.
- [x] `docs/e23-intent-gate.md` written; traceability rows REQ-080…084 added.

## Not included

- E24 groups and named wire sections (the cut list is still per strand).
- E25 smart jig v2 — the jig rules exist, the planner does not.
- E26 library recipes and E27 sketch-first input.
- A general constraint solver, a node graph or undo granularity beyond command replay.
