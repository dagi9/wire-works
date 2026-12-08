# koko wire works — Production Build

This repository is the clean production implementation. The earlier browser prototype is preserved under `reference/prototype/` and is not part of the build.

## Status

- **E0 PASS** — specification and runnable test baseline: `docs/e0-gate.md`
- **E1A PASS** — command shell, undo/redo, autosave, jobs, config: `docs/e1a-gate.md`
- **E1B PASS** — geometry-kernel boundary, analytic curves, OCCT WASM spike: `docs/e1b-gate.md`
- **E1C PASS** — sketch/feature commands, parametric expressions, live 2D SVG viewport: `docs/e1c-gate.md`
- **E1D PASS** — lazy hybrid 3D wire-preview viewport: `docs/e1d-gate.md`
- **E1E PASS** — material batches, calibration coverage, calibrated wire predictions: `docs/e1e-gate.md`
- **E1F PASS** — export manifests and 1:1 SVG with verification bar: `docs/e1f-gate.md`
- **E2 PASS** — strands, mirrored pairs, explainable MDF/peg jigs: `docs/e2-gate.md`
- **E3 PASS (proof scope)** — G02 freeform earring pair end-to-end: `docs/e3-gate.md`
- **E4 PASS (interchange scope)** — CSV/STL/STEP-boundary exports with manifests: `docs/e4-gate.md`
- **E5 PASS** — ring/pendant/cuff product generators: `docs/e5-gate.md`
- **E6 PASS** — weave crossing/over-under/collision core: `docs/e6-gate.md`
- **E7 PASS (release-candidate scope)** — earrings + pendants + rings + cuffs/weave + jig + interchange: `docs/e7-gate.md`
- **E8 PASS (first validation slice)** — calibration measurements, physical sign-off guard, release-label gating, springback, sweep start: `docs/e8-gate.md`
- **E13 PASS (design track)** — interactive canvas: pan/zoom, selection, marquee, snap grid, live readout: `docs/e13-gate.md`
- **E14 PASS (design track)** — pen tool with smooth Bézier nodes, direct anchor/handle editing, node-aware commands: `docs/e14-gate.md`
- **E15 PASS (design track)** — snap/guides, affine transforms, array, offset/fillet/split, arrange panel: `docs/e15-gate.md`
- **E16 PASS (design track)** — unified 2D↔3D: click-select in 3D, view presets, plane badge, make-strand from selection: `docs/e16-gate.md`
- **E17 PASS (design track)** — shape tools (rect/ellipse/polygon/star), knife tool, SVG import to sketch, CLI `shape` commands: `docs/e17-gate.md`
- **E18 PASS (design track)** — internal clipboard (cut/copy/paste/duplicate), `?` shortcut sheet, per-curve visibility, adaptive cubic sampling with 257-point cap: `docs/e18-gate.md`
- **E19 PASS** — embedded Guide with quick start, recipes, searchable manufacturing/export guidance, safe examples, shortcut reference: `docs/e19-guide-gate.md`
- **E21 PASS** — jewellery components: stones, beads, resin regions and findings as first-class objects, ghost rendering under the wire, canvas picking, inspector, command line (`stone add`, `bead add`, `resin add`, `finding add`), catalogue seeds: `docs/e21-components-gate.md`
- **E22 PASS** — makeability engine: check registry with ten rules (bend radius, wire length, stone clearance, bead bore, resin confinement, collision, symmetry, joint access, wrap and peg feasibility), advisory block/warn policy, Design Health strip, canvas severity markers, always-on makeability numbers: `docs/e22-makeability-gate.md`
- **E23 PASS** — design intent: relations (wrap, tangent, concentric, mirror, offset, equal length) with a pure deterministic recompute on dispatch, live parameter bindings (`parameterRefs`), Relations panel, command line (`relation wrap|tangent|concentric|symmetric|offset|length|remove`, `param set|remove`): `docs/e23-intent-gate.md`
- **E24 PASS** — groups and named wire sections: `GroupObject` model (membership holds wire paths *and* parts), nine group commands with atomic one-command membership edits, group-aware click/marquee/select-all, one-command group transform and section array, group-aware copy/paste/duplicate/cut, cut list grouped by named section, Groups panel, command line (`group add|rename|lock|unlock|hide|show|join|leave|delete`): `docs/e24-groups-gate.md`
- **E25 PASS** — smart jig v2 (the USP): path analysis (`run` / `bend` with radius and sweep / `wrap` / `corner` / `terminal`), peg planner with the roles `form|corner|anchor|wrapPost|mandrel|stop|depth` and **derived** sizes (bend peg Ø from the bend radius, wrap post ≥ 6 × wire Ø, mandrel = the part), bench-work classification (jump ring, wrapped loop, stone, bead, finding, resin) with the jig verdict `freehand|jig-recommended|jig-required` and a wrap solver, board layout (drill spacing ≥ 2 × Ø + 2 mm, 10 mm edge margin, MDF limits), derived operation sequence, cut list per named section with trim allowance, wrap consumption and stock recommendation, Jig panel, command line `jig v2 wire=0.8 radius=1.6 material=steel` (the v1 generator stays the default): `docs/e25-jig-v2-gate.md`
- **E26 PASS** — component library and technique toolbox: parametric library model (`LibraryEntry` with numbers, never frozen geometry), built-in catalogue (the gauges of appendix G, the beads, the findings, the jump rings of 10–18 g), the bead-hole rule of appendix G (the rule of thumb and the exact answer), the twelve techniques (bezel, prong, wrap, bail, bead on a head pin, eye-pin loop, jump ring, coil, spiral, ear wire, cuff, finger ring) that insert real, editable content and pass their own checks, the wrap frame whose corner is a bend the wire can really hold, the save/insert flow through the command log (`library add|remove`, `recipe <id> [key=value]`), the persistent user library (Electron file with a `localStorage` fallback), Library panel: `docs/e26-library-gate.md`
- **E27 PASS** — sketch-first input: an image underlay at a **known scale** (`UnderlayRecord` with `mmPerPx`, opacity, lock, origin and pixel size — stored in the document, so it survives a save and a replay), the stabiliser (exponential + predictive smoothing; the smoothed point never sits further than the documented tolerance from the raw sample, the first and the last sample are exact), the freehand stroke → a chain of **centripetal** Béziers in **one** command and one undo step (`stroke.add`), the contour trace (threshold → Douglas–Peucker → the crack-boundary silhouette of a bitmap) into a **component outline that stays editable curve data** (`component.trace`), underlay controls (scale, opacity, lock, remove) in the canvas toolbar, a Freehand tool (F), the trace entry point in the component inspector, command line (`underlay …`, `underlay remove`, `stroke …`, `trace <component> curve|points …`): `docs/e27-sketch-input-gate.md`
- **E28 PASS** — the bench outputs and the fork-ready weave: the **1:1 jig sheet** (the board outline, every drill coordinate from the stored board placements, a numbered peg map, the peg schedule, the operation summary and the 100 mm verification bar), the **printable cut list** per named section (HTML and Markdown, straight from the E25 cut list — no CSV), the **printable assembly checklist** (the derived operation sequence with the bench steps merged in, plus the tool list), three new export manifest kinds (`jig-sheet-1to1`, `cut-list`, `assembly-checklist`) and the **weave provider boundary** (`src/features/weave/`: the `WeaveProvider` contract, the registry, the stub that says the weave comes from the fork, and the engine quarantined behind the contract — `WeaveObject` stays in the document model): `docs/e28-outputs-gate.md`
- **Weave engine PASS** — the weave generator rebuilt as a real woven-wire-mechanics engine: base (foundation) wires plus a weaving wire with true 3D over/under, clearance and bend rules that refuse an impossible weave and say what to change, base wires that bow apart for the dive, weaving-draft notation (numbers and letters) with a live preview, a named pattern library and a seeded random generator, a parametric recipe plus a hand-made override layer (flip a crossing, drag a crossing, drag a base wire, add or remove a row or column, draw a wire on top), a dedicated Weave panel and command line, assembly instructions and a cut list, a bench-measurable prediction and a physical test that earns `ManufacturingValidated`, plus a twisted cord and a whip-stitch from the same engine: `docs/weave-techniques-gate.md`
- **Weave smart object PASS** — a woven panel is one object in the project, like a smart object in a picture: it moves and turns as a whole (a rigid placement around its own centre — a scale would change the length of every wire, so the size stays a recipe), and *Edit contents in 3D* opens the panel in its own space where every wire can be grabbed: the gizmo moves a whole wire, yellow handles pull one spot of it. The hand-made edits are deltas in the override layer, so they survive a change of the recipe, are undone by *Reset hand edits*, keep their wire when a base wire is removed and are counted in the cut list — with the advisory that a hand-shaped wire is no longer guaranteed by the solver: `docs/weave-smart-object-gate.md`
- **E29 PASS** — the bench assistant inside the app: **MiniMax M3.1 Flash served by NVIDIA** (`minimaxai/minimax-m3.1-flash` at `https://integrate.api.nvidia.com/v1`, NVIDIA's free trial access) grounded in a knowledge base that ships with the build (ten curated documents: the workflow, the command line, the numbers of the workshop, the techniques, the smart jig and the bench, the eleven checks, the tips and tricks of the bench, the troubleshooting, the map of the app and the limits of the assistant) and retrieved per question, the live document read as context, **four tools** (`run_command`, `inspect_document`, `look_up_knowledge`, `list_commands`), a step budget, an **approval before every command** (the exact command line is shown; a dismissed command never runs), every action a **command in the log** (undoable, replayable), the API key **outside the document** (in the desktop build it stays in the main process and the model call is proxied through it), the Assistant panel (panel registry) with a wide overlay over the canvas and a settings drawer: `docs/e29-assistant-gate.md`
- **Koko rebrand PASS** — the app is **koko wire works**: the supplied main logo (byte-identical) on a native splash that covers the real warm-up — the maker library, the assistant settings and the OpenCASCADE kernel — with live progress and a fail-safe; the workspace reorganised into task-based regions (File/Create/Export menus, a command dock, the Design/Library/Bench rail, the Inspector/Weave/Assistant tabs, the canvas tool rail, a concise footer); the Windows icon derived only from the supplied second logo. The `appId`, the IPC channels, the storage keys and the document schema are untouched, so every existing project, library and update keeps working: `docs/koko-rebrand-gate.md`
- **Weave discoverability PASS** — the weaving controls own the **Weave** tab of the right panel instead of one section in a long inspector column: the whole weaving form is there before the project has a weave, the creation form folds itself away once a panel exists, every woven panel is listed in a **Weaves** section of the design tree, picking a panel on the canvas or in the tree brings it to the front, and the drawdown grid carries the **U / D** letters of the weaving notation with its legend: `docs/koko-rebrand-gate.md`

Design track plan (E13–E18, Illustrator-grade freedom): `C:\Users\mahea\.opencode\plan\wire-works-design-freedom-e13-e18.md`

- Requirements traceability: `docs/requirements/traceability.csv`
- Object taxonomy: `docs/spec/object-taxonomy.md`
- Units/tolerances: `docs/spec/units-tolerances.md`
- Golden projects: `docs/spec/golden-projects.md`
- Calibration protocol: `docs/spec/calibration-protocol.md`
- Confidence labels: `docs/spec/confidence-labels.md`
- Project schema: `docs/spec/project-schema.md`
- Architecture decisions: `docs/adr/`

## Windows package and updater

The repository is configured for an unsigned Windows x64 NSIS installer and GitHub Releases updates. See `docs/packaging.md` for the full release runbook.

```powershell
powershell -ExecutionPolicy Bypass -Command "npm run dist:win"
```

The installer is emitted under `release/` together with `latest.yml`, which `electron-updater` uses to deliver updates from future releases. Installed copies check `dagi9/koko-wire-works` on GitHub.

## Commands

```powershell
powershell -ExecutionPolicy Bypass -Command "npm test"
powershell -ExecutionPolicy Bypass -Command "npm run typecheck"
powershell -ExecutionPolicy Bypass -Command "npm run dev"
powershell -ExecutionPolicy Bypass -Command "npm run dist:win"
```

### The assistant in the browser build

NVIDIA sends no CORS headers, so a browser page cannot call it directly — the call dies as *"Failed to fetch"*. The desktop build is unaffected: it proxies the call through the Electron main process, where the key lives. For the browser build (development), the Vite dev and preview servers forward `/api/nvidia` to NVIDIA from the machine, and the browser transport uses that path first. The key never travels with a project file in either build.

**Test the key** (the settings drawer of the assistant) reads NVIDIA's catalogue of models and makes one tiny call, so a refused key, a refused model and a wrong endpoint are told apart. A key that was pasted with a space or a newline at the end is refused by NVIDIA exactly like a wrong one — the app trims the key before it is sent.

### The body of the call, in the shape of the model

NVIDIA checks the body against the schema of the model, and most of those schemas say `additionalProperties: false` — a field the model does not know is refused. The models are not alike: `minimaxai/minimax-m3.1-flash` takes no `reasoning_effort` and no `tool_choice`, `moonshotai/kimi-k3.1-pro` takes a `reasoning_effort` but no `top_p`, and `nvidia/nemotron-3.5-lightning-30b-a3b` takes no `tools` at all.

The app therefore sends each model only the fields its schema declares (`src/ai/providerModels.ts`, read from the reference of NVIDIA), clamps the thinking depth to the depths the model knows, and tells the maker in the settings drawer when a model takes no depth or no tools. A model NVIDIA adds later is not in the table: the call then carries the whole body, and when the endpoint refuses a field the app tries again with a plainer body — so a new model works before the table knows it.

Canonical units are millimetres and degrees. Fabrication tolerances are separate from modelling tolerances.