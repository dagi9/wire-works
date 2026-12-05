# E26 gate — Component library and technique toolbox

Status: **PASS.** The parametric library model, the built-in catalogue (gauges, beads, findings), the twelve techniques of the toolbox, the save/insert flow, the persistent user library and the Library panel are shipped. Every technique inserts real content that the maker can move, change and check — and none of them produces a physically impossible state.

## What shipped

- **Library model** (`src/domain/library.ts`): `LibraryEntry` (`kind: 'stone' | 'bead' | 'finding' | 'recipe' | 'technique'`, `name`, `tags`, `params`, `source: 'builtin' | 'user'`), `LibraryStore = Record<ObjectId, LibraryEntry>` and the **additive** `Project.library` field. An entry is *parametric*: it holds the numbers of a part (width, height, bore, gauge…), never a frozen shape — so what comes out of the library is a live object that can still be edited. Resin is deliberately **not** a library part: a pour belongs to a project, not to a catalogue.
  - The catalogue seeds are data: the **gauge table** of appendix G (12–28 g, AWG/SWG diameters, with the typical use of every gauge), the **beads** (bore < outer diameter, always), the **findings** (ear wires, jump rings in 10–18 g, head pins, eye pins, bail, clasp) and the **stone seeds**. Every seed is unit-tested for its internal consistency (a lower gauge is a thicker wire, a bore is smaller than the bead, a jump ring sells only in 10–18 g).
  - The **bead-hole rule** of appendix G is reproduced exactly: `workshopGaugeForHoleMm(holeMm)` answers the rule of thumb of the workshop, `maxGaugeForHoleMm(holeMm)` gives the physical answer (the bore minus 0.1 mm of clearance, gauges 12–28 only, `28` as the fallback) and `gaugeFitsHole(gauge, holeMm)` never lets a wire through a bore that is too small. The tight row of the table — the 0.8 mm bore that does **not** take a 20 g wire (0.81 mm) — is a test, not a comment.
- **The twelve techniques** (`src/domain/recipes.ts`): `bezelStone`, `prongStone`, `wrapStone`, `bailForBead`, `headPinBead`, `eyePinLoop`, `jumpRing`, `coil`, `spiral`, `earWireAttach`, `cuff`, `ring`. Every technique carries its steps (the description, the materials, the tools, the time and the warnings), its confidence (`Heuristic`) and a **builder** that produces real components, real wire paths and real relations — the same objects the rest of the app works with. The instructions are ported from the prototype's `generateInstructions`; the resin numbers (`RESIN_TYPES`, the meniscus, the cure schedule) are ported from the prototype's `resin.ts`. The logic is ported; the files are not.
  - The **wrap frame** is the geometry a wire can really bend: the corner of a frame is a bend, so it has to hold the radius the wire can take in its temper (the conservative factor of 3 × wire Ø when the temper is unknown), and the frame has to clear the stone all the way round. A rounded corner swings back towards the part, so the offset grows until the corner keeps the working gap: the corner distance is `r − √2 (r − d)`, and the offset follows from it (`wrapFrameGeometry`). The relation carries the corner radius, so the frame is re-derived with it when the stone changes.
  - The **prongs** stand *beside* the girdle at the working gap and never through the stone, the **bail** is a loop whose radius holds a bendable bend, the **spiral** is fitted with Hermite tangents from the true spiral (a spline through sample points alone cuts the corners and would report a bend the wire never makes) and its inner turn is widened to the tightest bend the wire can take, the **jump ring**, the **eye-pin loop**, the **ear wire**, the **coil**, the **cuff** and the **finger ring** are drawn as the real wire or as the purchased part they are.
- **Commands** (`src/document/commands.ts`): `library.add` (save the selected part as an entry), `library.remove` and `recipe.insert`. Every one is a command (invariant I1), every one is id-seeded and replay-deterministic (invariant I7): the same command log produces byte-for-byte the same document. `recipe.insert` creates or reuses a sketch, inserts the components and the paths, creates the **group** (the named wire section of the technique), adds the `wrapAround` relations, recomputes them and puts the derived curves into the group.
- **Persistence** (`electron/main.cjs`, `electron/preload.cjs`, `src/platform/libraryStorage.ts`, `src/app/libraryStore.ts`): the maker's own library is written to `library.json` in the app's user-data folder through `wireworks.library.load/save`; the browser build falls back to `localStorage` (`LIBRARY_KEY = 'wireworks.library.v1'`). A broken file is read as an empty library and the entries that cannot be read are dropped — the maker never loses the panel to a corrupt file.
- **Library panel** (`src/app/LibraryPanel.tsx`, `src/app/panels/libraryPanel.tsx`): a registered sidebar panel (invariant I13) with a search field, the tag filters, the catalogue and the techniques, an **Insert** button and a **Save the selected part** button. The panel is the only place that touches the library of the machine; the document holds the maker's entries, the panel holds the catalogue.

## Scope completed

| Task | Status | Note |
|---|---|---|
| E26-T1 model | done | `src/domain/library.ts` — `LibraryEntry`, `LibraryStore`, `Project.library` (additive), the parametric entry helpers |
| E26-T2 seeds | done | the gauge table of appendix G, the beads, the findings (jump rings 10–18 g), the bead-hole rule of appendix G |
| E26-T3 techniques | done | `src/domain/recipes.ts` — the twelve techniques, the wrap frame geometry, the resin helpers ported from the prototype |
| E26-T4 commands | done | `library.add`, `library.remove`, `recipe.insert` — command-driven and replay-safe |
| E26-T5 persistence | done | `wireworks.library.load/save` (Electron) with the `localStorage` fallback |
| E26-T6 UI | done | the Library panel (search, tags, insert, save selection) through the panel registry |
| E26-T7 tests | done | `tests/e26-library.test.ts` (50) + `tests/e26-library-ui.test.tsx` (12) |
| E26-T8 gate + docs | done | this file, `docs/roadmap.md`, `README.md`, traceability REQ-094…097 |

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 48 passed (48)  Tests 563 passed (563)
                       (was 46/499; +2 E26 files, +64 E26 tests)
npx vite build     -> ✓ built in 1m 8s (production build served by vite preview)
```

> The production build needs about 1 GB of free memory: it renders a 65 MB wasm asset and gzips it for the size report. On a small machine the build aborts with *"JavaScript heap out of memory"* while the browser holds several preview tabs — close them and build again. The build itself is unchanged.

New tests:

- `tests/e26-library.test.ts` (50) — the model and the seeds (the gauge order, the beads, the findings, the jump rings of 10–18 g, the bore of a jump ring, the bead-hole rule, the tight row, the validation, the entry → spec → entry round trip, the search); the techniques (the twelve, the steps, the parameters, the content of every technique, the wrap frame, the corner radius of a frame, the prongs outside the stone, the ring as one closed circle, the tags, the resin seeds, the meniscus, the cure schedule); the commands (save, refuse a duplicate, remove, insert, the wrap relation, the editability, **every technique without a physically impossible state**, the heuristic advisories, the unknown technique, the replay equality, the deterministic ids); the persistence (the round trip, the broken file, the dropped entries, the readable file, the empty library); the command line (`library add`, `library remove`, `recipe`, the refusals); and the library in the document (an old document without a library, the saved part in the count).
- `tests/e26-library-ui.test.tsx` (12) — the Library panel (the catalogue, the techniques, the search, the tag filter, the insert, the save selection, the remove, the panel-registry registration, no spontaneous document change).

Browser verification on the running production build (`vite preview`, Chrome, zero console errors):

- the **Library** panel is in the sidebar with the search field, the tag filters, the catalogue and the twelve techniques;
- `Bezel stone` → **Insert**: the status bar reports `OK: recipe.insert`, the group **bezel stone** holds the stone and the derived frame (four lines and four arcs), and the Design Health strip reads **All clear · 0 would block · 0 warnings · 0 info**;
- `Prong stone` → **Insert**: the group holds the stone and the four prongs, the prongs stand outside the stone, **0 would block**;
- `Spiral` → **Insert**: the group holds the 36 cubic curves of the spiral, **0 would block**;
- `Bead on a head pin` → **Insert**: the group holds the bead and the purchased head pin (no wire — there is nothing to cut), **0 would block**;
- **zero console errors** in the whole session.

## Defects found and fixed during the gate

- **The frame of a stone had a bend the wire could not hold.** The bezel recipe derived the frame with the plain gap (0.6 mm for a Ø0.8 mm wire), so every corner was a 0.6 mm bend — four blocking `minBendRadius` findings. The frame is now built from `wrapFrameGeometry`: the corner radius is the bend the wire can take (3 × wire Ø when the temper is unknown) and the offset grows until the rounded corner keeps the working gap, because a corner that is rounded more than the gap cuts into the corner of the part (`r − √2 (r − d)`).
- **The relation dropped the corner radius.** `recipe.insert` built the `wrapAround` relation without `cornerRadiusMm`, so the frame was re-derived with the offset distance as the corner radius and the good geometry was lost on the first recompute. The relation now carries the radius, and the corner radius of the frame survives a change of the stone.
- **The prongs ran through the stone.** The prong recipe drew the prongs on the outline of the stone, so the wire body overlapped the stone by 0.3 mm — four blocking `stoneClearance` findings. The prongs now stand beside the girdle at the working gap; the maker presses them over at the bench.
- **The bail was a bend the wire could not hold.** The bail of the bead was a 2 mm arc of a Ø0.8 mm wire — the temper needs 2.4 mm. The bail radius is now at least the bend radius of the wire.
- **The spiral reported bends the wire never makes.** The spiral was fitted with a Catmull-Rom spline through the sample points of the spiral; the spline cuts the corners, so the tightest bend of the fitted curve was a quarter of the spiral radius — ten blocking `minBendRadius` findings. The spiral is now fitted with Hermite tangents taken from the true spiral (the bend of the fitted curve is the bend of the spiral), and the inner turn is widened to the tightest bend the wire can take.
- **A closed loop was judged as a free bend.** `minBendRadius` applied the temper rule to a closed path — but a closed path is a **wrap**: the wire is coiled around a mandrel, which holds the bend on every side. The rule now reads a closed path as a wrap (the same reading as the E25 path analysis, which gives it a post and not a form peg) and blocks only what cannot be made at all: a loop that is smaller than the wire itself.
- **The bead and the head pin overlapped.** The head-pin recipe put the pin through the bead, so the two parts overlapped by 0.81 mm — a blocking `componentCollision`. The head pin is a *purchased* part: the maker buys it, threads the bead on and pushes the bead down to the flat head. The pin now rests against the head (the two parts touch, they do not overlap) and the recipe inserts no wire — there is nothing to cut.
- **The eye and the ear wire carried a bore where a post belongs.** The eye of an eye pin and the eye of an ear wire are bores for jump rings, but `wrapFeasibility` reads the bore of a finding as the post that carries the wrap and reports *"a 1.2 mm hole cannot carry a Ø0.8 mm wrap"*. The rule is a **Heuristic** advisory and stays as it is (it is the E22 registry, and the catalogue's own findings raise it too) — it never blocks, and the E25 jig planner gives the maker a proper wrap post of 6 × wire Ø when the path needs one. Tracked as a known model limitation.

## Boundary

- The techniques are **heuristics**: a recipe cannot read the material batch of the project it lands in, so the wrap frame assumes the conservative temper factor of 3 × wire Ø. A maker who knows their wire (dead-soft, 1.0×) can change the corner radius of the frame afterwards, and the makeability engine then measures the wire they really have.
- The library holds **parametric numbers**, not geometry: an entry is a recipe for a part, and the part that comes out of it is a live object. There is no supplier CSV import, no community sharing and no cloud sync (out of scope for E26, decision D4).
- Resin is not a library part: a pour belongs to the project it is poured in.
- A finding has no orientation in the 2.5D model: a head pin is drawn as a bar along the x-axis, and the maker rotates the group when the piece needs it the other way round.
- `wrapFeasibility` reads every bore of a finding as a wrap post — see the defects above. It is an advisory, not a block.
- E27 (sketch-first input) and E28 (the printable guide, the SVG/PDF peg diagram, STEP/STL) are still ahead.

## E26 exit criteria

- [x] The library model is parametric and serialisable; the catalogue seeds are data and are internally consistent.
- [x] The bead-hole rule of appendix G is reproduced, and the tight row of the table is honoured.
- [x] The twelve techniques of the roadmap exist, each with steps, materials, tools and a confidence.
- [x] Every technique instantiates real objects and relations, is editable afterwards and **passes its own checks**: no technique produces a blocking finding.
- [x] The wrap frame clears the stone it wraps, with a corner the wire can really bend.
- [x] Save and insert are command-driven and replay-safe; a document replays to exactly the same project.
- [x] The library survives a restart in the desktop app and still works in the browser.
- [x] Every advertised command parses under `parseCommandLine` (invariant I10).
- [x] The new panel goes through the panel registry (invariant I13).
- [x] `npm run typecheck`, `npm test` and the production build are green.
- [x] `docs/e26-library-gate.md` written; traceability rows REQ-094…097 added.

## Not included

- E27 — sketch-first input (the underlay, the stabiliser, the stroke that becomes geometry).
- E28 — the printable guide: the SVG/PDF peg diagram, the cut-list file, the assembly checklist, STEP/STL where they are relevant.
- The maker's own **recipes**: the library holds the catalogue and the twelve techniques, but a maker cannot yet write a technique of their own (that is the recipe editor, not in this phase).
- The library does not read the **supplier catalogue** of a CSV (decision D4 — out of scope).
