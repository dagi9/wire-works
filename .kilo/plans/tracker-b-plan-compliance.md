# TRACKER-2 — plan compliance and code-quality review

Audit target: current working tree at `koko wire works` v2.0.0, including the uncommitted full-GUI conversion and in-flight embedded-sketch work. Inspection date: 2026-12-15.

## 1. Architectural rules check

### Fixed-rule verdict

| Rule | Verdict | Evidence |
|---|---|---|
| Project schema | **PRESERVED** | `PROJECT_SCHEMA` remains `wireworks.project/0.1` (`src/domain/project.ts:7,82-84`). New `WeaveSketchContents` and `weaveOwner` are optional/additive (`src/domain/objects.ts:86-118,216-217`); no schema bump or migration was introduced. |
| Command log format | **PRESERVED** | Envelope shape and sequencing remain `{ seq, command }` with contiguous sequence validation (`src/document/store.ts:4-7,24-29,51-74`). The new `weave.*` commands are typed variants in the existing union (`src/document/commands.ts:443-491`). |
| Autosave | **PRESERVED** | Autosave key remains `wireworks.autosave.v1`; scheduling/flush/load/clear semantics are unchanged (`src/document/autosave.ts:4-41`). Dispatch still schedules only after a successful command application (`src/app/store.ts:149-163`). |
| Storage keys | **PRESERVED** | No diff exists in `src/platform/`, `src/app/libraryStore.ts`, `src/app/aiStore.ts`, or `src/document/autosave.ts`; the established library, AI-settings, and autosave keys remain in force. |
| IPC channels | **PRESERVED** | No diff exists in `electron/main.cjs` or `electron/preload.cjs`; all channel strings remain as declared (`electron/main.cjs:6-12,574-655`, `electron/preload.cjs:3-41`). |
| App identity | **STRING IDENTITY PRESERVED / PACKAGING BROKEN** | `appId`, Windows AppUserModelId, product name, artifact name, and publisher identity remain unchanged (`electron-builder.yml:1-3,36`, `electron/main.cjs:710`). However, tracked `build/icon.ico` and `build/icon.png` are deleted while required by packaging (`electron-builder.yml:9-10,21`), which blocks the Windows installer/brand gate. |
| Undo/redo | **CORE PRESERVED; ONE REGRESSION** | Undo/redo still rebuild from the command log and preserves future entries (`src/app/store.ts:174-189`). Project Settings can submit two commands for one form action (`src/app/dialogs/ProjectDialogs.tsx:44-52`), weakening the required one-action/one-undo behavior. |
| File compatibility | **PRESERVED for existing files; EMBEDDED PATH INCOMPLETE** | Old projects remain additive-compatible and are replay-validated (`src/document/store.ts:51-74`). New embedded sketches live in `project.objects` but not `project.objectIds`, matching the intended authoritative-record rule (`src/document/commands.ts:2438-2523`). The embedded-sketch plan is nevertheless incomplete (see section 2 and blocking findings). |

**Schema/IPC/storage-key drift:** none found. There is therefore no schema/IPC/key-drift blocking finding. The blocking failures are instead missing packaging assets, disconnected Library workflows, and incomplete/unsafe embedded-sketch behavior.

### Architectural observations

- The typed-command boundary remains intact: normal GUI paths dispatch `Command` objects through `src/app/store.ts:149-163`; the internal parser remains available for the assistant. This agrees with the full-GUI plan's fixed decision at `.kilo/plans/1796800484086-full-gui-no-cli.md:13`.
- `src/document/commands.ts` now owns document-to-provider resolution for embedded sketches (`src/document/commands.ts:1367-1431`), and the provider still receives plain recipe/override geometry. This preserves the provider boundary described in `.kilo/plans/1796800900929-woven-object-embedded-sketch.md:142-148`.
- The embedded master/base records are stored in `project.objects` and omitted from `project.objectIds` (`src/document/commands.ts:2438-2523`), so ordinary top-level rendering/export paths do not automatically duplicate the source sketch. Consumer auditing is incomplete: the Strand dialog builds from every sketch object (`src/app/dialogs/ProjectDialogs.tsx:150`) and clipboard ownership scans every sketch (`src/app/clipboard.ts:24-46`) without excluding `weaveOwner` sketches.
- The full-GUI conversion adds no visible `Ctrl+K` command focus path in `App.tsx` (`src/app/App.tsx:265-281`), but stale command-dock CSS and command-dock terminology remain (`src/app/styles.css:21-24,109-123`).
- The current uncommitted tree typechecks (`npm run typecheck`, 2026-12-15), but the full Vitest run did not complete within five minutes and reported failures in brand assets, shell layout, workspace UI, and Weave discoverability before timeout.

## 2. Plan-completion matrix

### Full-GUI-no-CLI plan, sections 1-7

| § | Status | Targeted evidence |
|---|---|---|
| 1 Shared GUI infrastructure | **PARTIAL** | Accessible dialog, typed requests/host and presentation exist (`src/app/dialogs/Dialog.tsx:11-54`, `types.ts:10-23`, `WorkspaceDialogs.tsx:12-35`, `src/app/actionPresentation.ts:128-141`), but the shell omits `openDialog` from `panelContext` (`src/app/App.tsx:443-453`). |
| 2 CLI chrome/navigation | **PARTIAL** | Command bar and Ctrl+K branch are gone (`src/app/App.tsx:265-281`); visible `run:`/syntax remains (`App.tsx:346,401`, `src/app/SketchView.tsx:1337`, `src/ai/knowledge/01-workflow.md:67-75`, `08-troubleshooting.md:7-9`), and Edit/Bench menus are incomplete (`App.tsx:513-554`). |
| 3 Project/design/geometry | **PARTIAL** | Settings, parameters, sketch and exact-geometry forms exist (`src/app/dialogs/ProjectDialogs.tsx:33-138`, `GeometryDialog.tsx:9-49`), but split remains fixed at `t=0.5` (`src/app/CurveInspector.tsx:182-187`). |
| 4 Focused creation forms | **DONE** | Product, component and jig forms dispatch typed commands (`src/app/dialogs/ProductDialog.tsx:15-36`, `ComponentDialog.tsx:16-56`, `JigDialog.tsx:8-33`). |
| 5 Groups/relations/Library | **PARTIAL** | Atomic group membership exists (`src/app/GroupPanel.tsx:164-176`); relations expose creation options but no existing-value edit (`src/app/RelationPanel.tsx:96-177,204-253`); Library dialog wiring is absent at the shell (`App.tsx:443-453`; `src/app/panels/libraryPanel.tsx:18-19`). |
| 6 Complete Bench workspace | **PARTIAL** | Materials/calibration/fixtures/measurements/specimens/results/release records and forms exist (`src/app/BenchWorkspace.tsx:16-175`), but the Bench menu exposes only Open Bench/Generate jig (`App.tsx:550-554`) and release remains a manually selectable label (`BenchWorkspace.tsx:148-157`). |
| 7 Retain/audit Weave GUI | **PARTIAL** | Creation, techniques, pattern/draft/seed, placement, hand edits, material and measurement UI exist (`src/app/panels/weavePanel.tsx:305-506,718-798,1310-1537`); numeric fields still dispatch per change (`weavePanel.tsx:718-733,1341-1537`). |

### Embedded-sketch plan, tasks 1-7

| Task | Status | Targeted evidence |
|---|---|---|
| 1 Canonical contour | **DONE** | Deterministic ordering/reversal, seam/winding, gap/branch/self-intersection rejection (`src/app/shapeOutline.ts:478-576`). |
| 2 Embedded document data | **PARTIAL** | Optional owner/contents and semantics exist (`src/domain/objects.ts:83-117,213-217`; `src/document/commands.ts:443-496`), but consumer audit is incomplete: Strand selects every sketch (`src/app/dialogs/ProjectDialogs.tsx:150`) and no focused new-field tests were found. |
| 3 Atomic conversion | **DONE** | `weave.convert` creates embedded records/version-2 semantics and resolves atomically (`src/document/commands.ts:2410-2523`). |
| 4 Rebuild owners | **PARTIAL** | Embedded resolver/rebuild and warp/base commands exist (`commands.ts:1367-1431,2525-2576`); generic owned-sketch synchronization (`commands.ts:1529-1542`) does not demonstrate every node/pen/transform/paste path, and focused replay evidence is absent. |
| 5 Deterministic warp | **DONE** | Serializable arc/bulge/wave/twist ops, bounded sampling and finite checks (`src/geometry/sketchWarp.ts:8-39,129-151`). |
| 6 Base/weft stages | **PARTIAL** | Version-2 branch, stable-key map, fixed stations and transported frames exist (`src/features/weave/engine/recipe.ts:644-685`; `geometry/smartShapeWeave.ts:93-212`; `geometry/path3d.ts:168-190`), but the engine still consumes indexed arrays after key resolution (`smartShapeWeave.ts:99-103`). |
| 7 Actual-geometry validation | **PARTIAL** | Degenerate frames and bend errors are checked (`smartShapeWeave.ts:104-105,153-192`), but no base/base, base/weft, weft/weft collision pass or broad-phase index is present; `clearanceReport` is imported but unused (`smartShapeWeave.ts:4-9`). |

## 3. Code-review baseline for the uncommitted diff

- **App.tsx split:** extract `src/app/shell/AppHeader.tsx` (menus), `src/app/shell/WorkspaceLayout.tsx` (panel routing/three-row shell), `src/app/shell/useExportActions.ts` (exports/manifests; current `App.tsx:304-440,557-653`), `src/app/weave/useWeave3dActions.ts` (placement/strand edits; `App.tsx:189-244`), and `src/app/underlay/useUnderlayActions.ts` (`App.tsx:338-384`); leave `App.tsx` as orchestration only.
- **commandLine.ts split:** retain `src/app/commandLine/index.ts` as the `parseCommandLine`/`withProject` facade; move shared tokenization to `parseCore.ts`, and domain parsers to `components.ts`, `relations.ts`, `groupsLibrary.ts`, `sketchGeometry.ts`, `weave.ts`, `bench.ts`, `products.ts` (current parser boundaries: `commandLine.ts:20-578,579-1072,1073-1720`).
- **Dead/duplicate Builder-1 paths:** the immediate Library insertion fallback duplicates the dialog path and silently bypasses configuration (`src/app/LibraryPanel.tsx:142-166`); make `onConfigure` required and delete that fallback. Project Settings manually loops commands and bypasses the shared error hook (`src/app/dialogs/ProjectDialogs.tsx:39-52`). Repeated `now()` factories and repeated group/relation/library dispatch wrappers should use one command-time/result helper.
- **Error gaps:** Group, Relation and Library ignore `dispatchCommand` failures (`src/app/GroupPanel.tsx:59-75,128-182`; `RelationPanel.tsx:96-177,204-206`; `LibraryPanel.tsx:168-181,264-270`); Project Settings can silently fail its first command; JSON import has no local failure boundary (`src/app/App.tsx:314-316`); export generation outside STEP lacks failure handling before manifest dispatch (`App.tsx:398-440,557-650`).
- **One-edit/one-command:** reuse the proven draft/onBlur pattern (`src/app/CurveInspector.tsx:52-72`; `src/app/ComponentInspector.tsx:46-80`). Add `src/app/controls/CommitField.tsx`: `onChange` updates only a local draft; Enter/blur validates and dispatches once; Escape reverts; a rejected command keeps the draft and shows the error, with no document/command-count change. Do not debounce-to-multiple-commands. Continuous gestures preview locally and dispatch on pointer-up. Weave `applyToActive` and text fields must use this hook, not `onChange` dispatch (`ComponentInspector.tsx:244-248,320-343,455-463`; `weavePanel.tsx:718-733,1341-1537`).

## 4. Parallel-work safety map

| Residual file | Rule |
|---|---|
| `src/app/panels/registry.ts` | Builder 1 single owner; Builder 2 panel-contract needs are bounded patch requests. |
| `tests/setup.ts`, `vite.config.ts` | Builder 1 owns test infrastructure; Builder 2 submits helper/config patches. |
| `package.json` | Builder 1 owns scripts/dependencies; Builder 2 requests changes; merge package wiring after Builder 2 declares no dependency need. |
| `index.html` | No-touch/PM-only; title is protected (`index.html:6`). |
| `src/app/styles.css`, `src/app/styles/**` | Builder 2 owns CSS; Builder 1 submits class/token contracts, never edits CSS. |
| `src/app/SketchView.tsx`, `src/app/Viewport3D.tsx` | Separate owners (Builder 1/Builder 2); cross-owner canvas/token changes use the current board patch request. |
| `tests/koko-workspace-ui.test.tsx` / `tests/koko-weave-ui.test.tsx` | Builder 1 owns workspace/functional assertions; Builder 2 owns Weave assertions; cross-owner expectations use patch requests. |
| `src/app/actionPresentation.ts`, `src/features/weave/**`, `src/export/**` | Currently unpartitioned; assign one owner before M3, preferably Builder 1 for document/engine and Builder 2 only for presentation surface. |

## 5. Blocking findings for the remaining milestones

- **M1:** Library Insert/New entry remain disconnected because `openDialog` is absent from `panelContext` (`src/app/App.tsx:443-453`; `src/app/panels/libraryPanel.tsx:18-19`). M1 also fails visible-CLI, menu completeness, arbitrary split and editable-relation requirements (`App.tsx:346,401,513-554`; `SketchView.tsx:1337`; `CurveInspector.tsx:182-187`; `RelationPanel.tsx:96-206`).
- **M1 atomicity:** per-keystroke text/numeric dispatch and two-command Project Settings violate one-edit/one-undo (`src/app/ComponentInspector.tsx:244-248,341-343`; `src/app/panels/weavePanel.tsx:718-733,1341-1537`; `src/app/dialogs/ProjectDialogs.tsx:44-52`).
- **M2:** sampled code shows the CSS split/token set, not a code defect (`src/app/styles.css:1-4`; `styles/tokens.css:1-107`), but M2 remains gate-blocked until undefined-token, >=3:1 border/contrast and splash/brand evidence is recorded.
- **M3:** menus handle only Escape/outclick and child items lack `menuitem` semantics (`src/app/Menu.tsx:23-40,57-65`); Help and wide Assistant overlays have no focus trap/return-focus handling (`src/app/HelpPanel.tsx:44-53,144-151`; `src/app/AssistantPanel.tsx:374-398`).
- **M4:** packaging still requires `build/icon.{ico,png}` (`electron-builder.yml:9-10,21`), and export failures other than STEP can escape without status/manifest discipline (`src/app/App.tsx:398-440,557-650`).
- **M4/A1 evidence (not a schema blocker):** accepted fields must have focused round-trip/replay evidence for `weave.convert`, warp/base commands, owned-sketch deletion and legacy recipe compatibility (`src/document/commands.ts:2410-2576`); targeted test search found no such new-field tests. Also exclude embedded sketches from every object-enumeration consumer before manufacturing exports (`src/app/dialogs/ProjectDialogs.tsx:150`).
