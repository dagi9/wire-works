# Koko rebrand gate — koko wire works, the launch experience and the workspace cleanup

Status: **PASS.** The app is now **koko wire works**. The visible product name, the artwork, the installer, the guide, the assistant and the exports carry the new identity; the launch shows the supplied main logo on a native splash that covers the real warm-up; and the workspace is reorganised into task-based regions. Nothing was removed: every command, panel, export and check is still reachable.

This gate sits on top of E29 (and the E30 weave smart object that landed with it). It changes the **surface**, never the **data contract**: the document schema, the IPC channels, the storage keys, the `appId` and the AppUserModelId are untouched, so existing projects, autosaves, the user library, the assistant key and the pinned shortcuts keep working.

## 1. What "koko wire works" means in the code

| Surface | Before | After | File |
|---|---|---|---|
| Window title / HTML title | Wire Works CAD | **koko wire works** | `index.html`, `electron/main.cjs` |
| Product name / shortcut | Wire Works CAD | **koko wire works** | `electron-builder.yml` |
| Installer artefact | `Wire-Works-CAD-Setup-…` | `koko-wire-works-Setup-…` | `electron-builder.yml` |
| Header wordmark | — | `koko` in pink + `wire works` in neutral | `src/app/App.tsx` |
| Help / guide / update status | Wire Works CAD | **koko wire works** | `src/app/HelpPanel.tsx`, `src/app/DesktopUpdateStatus.tsx` |
| Assistant identity and knowledge | Wire Works CAD | **koko wire works** | `src/ai/prompt.ts`, `src/ai/tools.ts`, `src/ai/knowledge/01-workflow.md` |
| Component and catalogue seeds | Wire Works CAD | **koko wire works** | `src/domain/components.ts`, `src/domain/catalogueSeeds.ts` |
| STEP export metadata | `Wire Works CAD — <project>` | `koko wire works — <project>` | `src/export/step.ts` |
| Desktop smoke script | Wire Works CAD | **koko wire works** | `scripts/smoke-desktop.ps1` |
| README / this gate | Wire Works CAD | **koko wire works** | `README.md`, `docs/koko-rebrand-gate.md` |

`grep "Wire Works" src` returns nothing.

### What deliberately did **not** change

- `appId: com.dagi9.wireworks` — the installer identity, so the update channel and the uninstall path keep working.
- The Windows AppUserModelId.
- The IPC channel names (`wireworks:library-load`, `wireworks:startup-progress`, `wireworks:update-state`, …).
- The storage keys (`wireworks.*`).
- `package.json` `name: wire-works-cad` — it is the `userData` folder name, and changing it would strand the maker's library, the assistant settings and the autosaves.
- The document schema and `.wireworks.json`.

## 2. The artwork — supplied files only

Nothing was generated, redrawn, vectorised or recoloured.

| File | Source | SHA-256 |
|---|---|---|
| `public/brand/koko-main-logo.png` | `00_main_logo__color.png` | `DC546901B5DA72A6679B13A6A9312ED57F469418CD82DA2E83CEE964473789C2` |
| `public/brand/koko-mark.png` | `2nd_logo__color@2x.png` | `4322B5027FDC6C96AFD0328B41DE028B66B68590F388EB73EB48A8A308E275B7` |

Both are **byte-for-byte copies** of the supplied files; the hash test fails if either is edited.

The Windows icon is the only derivative, and it comes from the **second** logo alone: `scripts/prepare-brand-assets.ps1` crops and resamples `public/brand/koko-mark.png` into `build/icon.png` (512 × 512) and `build/icon.ico` (seven PNG frames, 16 → 256 px). The test reads the ICO header and checks the frame list.

The colour system comes from the pixels of the artwork: near-black surfaces, koko teal `#3fc2b2` for primary actions and selection, koko pink `#ed6e88` for identity. No unrelated blue accent remains. The type stack is `Inter, "Segoe UI", system-ui, sans-serif` with **no font download**.

## 3. The launch — a native splash over the real warm-up

The splash is a real second window, not a painted div.

- **The window** (`electron/main.cjs`): frameless, centred, 480 × 520, `skipTaskbar`, near-black background, titled `koko wire works`. The main window is created **hidden at the same time**, so the two run concurrently.
- **The splash document** (`public/splash.html`): the supplied main logo as the hero, the words `koko wire works`, a slim teal activity indicator and a live status line (`#startup-status`, `aria-live="polite"`). CSS only — no second artwork, no remote font, no script that fetches anything.
- **The warm-up** (`src/app/startup.ts`): `createApplicationWarmup` is a **single-flight** runner. It loads the maker's library, loads the assistant settings and starts the OpenCASCADE WASM kernel, each behind a 9 s per-stage timeout, and a stage failure is logged but never fatal — a broken kernel must not trap the maker.
- **The bridge**: the preload exposes `window.wireworks.startup.reportProgress` / `reportReady`; the main process forwards the progress to the splash and watches for ready.
- **The reveal**: the main window is shown only when the renderer is ready **and** the splash has been up for at least 1000 ms, and the splash is closed **before** the main window appears. A 13 s fail-safe releases the maker even if the renderer never signals.
- **The failure path**: a failed renderer load swaps in a recovery page in the main window; a failed splash load closes the splash rather than hanging.

### Two launch bugs found and fixed by this gate

1. **The status line never moved.** `updateSplashStatus` was guarded by `webContents.isLoading()`, and Electron reports `isLoading() === true` *even during* `did-finish-load`, so every update was silently dropped and the splash kept its static text for the whole launch. The readiness of the splash is now tracked explicitly (`splashReady`) from the load event.
2. **The wide assistant covered the command dock.** The overlay was pinned with `inset: 84px … 52px …`, which was below the 64 px header but *above* the 44 px command row, so it swallowed the clicks on the command input.

Both are locked by tests (`tests/koko-startup.test.ts`, `tests/koko-shell-layout.test.ts`).

## 4. The workspace — task-based regions

The old shell mixed about twenty export, create and file controls into one toolbar, and both sidebars were long undifferentiated stacks. The new shell (`src/app/App.tsx`, `src/app/Menu.tsx`, `src/app/styles.css`):

- **A branded header** — the second mark, the wordmark, the project name and the Preview badge; **File**, **Create** and **Export** menus; Undo, Redo, **Save**, **Assistant**, **Guide**. The menus are ordinary accessible controls with Escape and outside-click handling (`src/app/Menu.tsx`).
- **A command dock** — one compact row: the command line, a teal prompt, a **Run** button and `Ctrl+K` to focus. It stays the assistant's only mutation seam.
- **A left rail** — **Design**, **Library**, **Bench**. The panels behind them are still registered through the panel registry (invariant I13); the tab state itself never enters the document.
- **A canvas tool rail** — Select, Pen, Freehand, Shapes, Knife, Pan — and a compact floating view bar (2D/3D, zoom, Fit).
- **A right inspector with three tabs** — **Inspector**, **Weave** and **Assistant**, all collapsible. The Inspector tab hosts the registered inspector panels, the Weave tab hosts the weaving panel, and the Assistant tab hosts the registered assistant panel; the header action opens the wide chat over the canvas.
- **A concise footer** — the status message, the advisory design-health count, the command count, autosave, update and version.

### The layout bug that this gate found

At the narrow breakpoint (≤ 940 px) the drawer panels become `position: absolute`, but `.workspace` was `position: static`. The absolute containing block therefore fell through to the **body**, the inspector slid up over the header and the command dock, and the maker's clicks on **Run** and on the right-hand end of the command input landed on the panel instead of on the control. The command was never dispatched: the status stayed `Ready` and the input kept its text. It looked exactly like an input being rejected.

The fix is `.workspace { position: relative; }` — the drawers are now contained in the workspace row — plus a shared set of shell-height tokens (`--shell-header-h`, `--shell-commandbar-h`, `--shell-footer-h`) so the floating assistant overlay can never drift over the command dock again. Verified in the browser with `document.elementsFromPoint`: **Run**, **Save** and the command input all report as the top-most element at their own centre, and a real command runs (`sketch Earring` → `circle 0 0 12` → `jig v2` → status `OK: jig.generate`, input cleared, `commands: 9`).

## 4a. The weave — found, not buried

The rebrand itself hid the weaving controls: `weavePanel.isVisible` only showed the panel once the project already had a weave, and even then it sat inside the **Inspector** column under the project, the selection, the relations, the predictions, the tolerances and the policy — a 3 285 px scroll inside a 434 px viewport, with the panel's own name 1 069 px down. A maker asked where the weave was, and the honest answer was: nowhere you can see it.

The fix keeps every control and only changes where the surface lives:

- **The Weave tab.** The registered weave panel (`src/app/panels/weavePanel.tsx`, still routed through the panel registry — invariant I13) owns the third tab of the right panel, next to **Inspector** and **Assistant**. It is no longer one section in the middle of a long column.
- **Always reachable.** `weavePanel.isVisible` is feature-gated only, so the weaving form is there **before** the project has a weave — the maker can start one without already owning one.
- **The creation form folds away.** The form is a `<details>` block: it is open when the project has no weave and folds itself shut as soon as the first panel exists, so the panel of the piece is the first thing on screen. It is one click away again (`+ New weave`).
- **The panel follows the selection.** Picking a woven panel on the canvas or in the design tree makes it the active panel in the Weave tab.
- **The weaves are listed in the design tree.** A **Weaves** section sits between *Components* and *Sections*; every woven panel of the project is in it, and clicking one selects it and opens the Weave tab. The empty state points at the tab.
- **The shortcuts point at it too.** *Create ▸ Weave* opens the Weave tab after the command runs, and picking a woven panel in the 3D viewport does the same (unless the maker is in the Assistant).
- **The interlacement is legible.** The drawdown grid now carries the letters of the weaving notation — **U** where the base wire passes over the weaving wire, **D** where it dives under — with the legend under it, so the over/under pattern can be read without opening anything.

Nothing was removed: the technique, pattern, seed, draft, dimensions, wire diameters, bend, clearance, tail, cylinder and bow fields, the placement, the rows-and-columns editing, the physical test, the cut list, the assembly steps and the checks are all still there, in the same panel, in the same order.

## 5. What did not change

- **No feature was removed.** Sketching, the checks, the library, the weave, the jig, every export and the assistant are all still reachable; the cleanup only moved them.
- **No new runtime dependency** and **no remote font** — `package.json` dependencies are unchanged.
- **No change to the jewellery rules**, the command grammar, the document schema, the weave provider contract or the assistant tool reach.
- **Every mutation still goes through a command.** Menu, tab and panel state never enter the command log.
- **Every export still dispatches `export.add`.**
- `docs/packaging.md` is untouched, and **no release was published**.

## 6. Scope completed

| ID | Work | Status | Note |
|---|---|---|---|
| K1 | Copy the supplied assets; derive the Windows icon from the second logo only | done | `public/brand/*`, `scripts/prepare-brand-assets.ps1`, `build/icon.png`, `build/icon.ico` |
| K2 | Brand tokens and the rename of the runtime/product surfaces | done | `src/app/styles.css`, `index.html`, `electron-builder.yml`, `electron/main.cjs`, `package.json` |
| K3 | Header with the File / Create / Export menus, without changing command or export behaviour | done | `src/app/App.tsx`, `src/app/Menu.tsx` |
| K4 | Workspace tabs, tool rail, view bar and the responsive layout | done | `src/app/App.tsx`, `src/app/styles.css` |
| K5 | Native splash, the startup bridge and the concurrent warm-up | done | `public/splash.html`, `electron/main.cjs`, `electron/preload.cjs`, `src/app/startup.ts` |
| K6 | The guide, the assistant and the documentation say koko wire works | done | `src/ai/*`, `src/app/HelpPanel.tsx`, `README.md`, `docs/roadmap.md` |
| K7 | The browser and the native desktop gate | done | see the evidence below |
| K8 | Commit on `feature/koko-rebrand` | done | the merge into `main` stays a deliberate, separate step |

## 7. Evidence

### Gates

| Gate | Result |
|---|---|
| `npm run typecheck` | clean |
| `npx vitest run` | **69 files / 908 tests, 0 failed** |
| `npx vite build` | built (1793 modules) |
| `node --check electron/main.cjs` | ok |
| `node --check electron/preload.cjs` | ok |

### The browser build (production `dist`, served by `vite preview`)

- The wordmark reads **koko wire works**; the title is **koko wire works**.
- File, Create and Export menus open and close on Escape and on an outside click.
- The Design / Library / Bench tabs, the Inspector / Weave / Assistant tabs and the wide assistant overlay all work.
- `Ctrl+K` focuses the command dock. `sketch Earring`, `circle 0 0 12` and `jig v2` all run (`commands: 9`, status `OK: jig.generate`, the input clears).
- The Export menu writes a cut list and the status becomes `OK: export.add`.
- **Zero console errors.**

### The weave, in the browser

- The right panel reads **Inspector | Weave | Assistant**.
- With an empty project the Weave tab shows the whole weaving form: technique, pattern, seed, draft, width, height, base wires, picks, the two wire diameters, bend, clearance, tail, cylinder, bow and **Create weave**.
- After **Create weave** the creation form folds itself away and the panel of the piece is at the top of the tab: its name, its technique, the **U / D** drawdown grid with the legend, *Edit contents in 3D*, the placement and then the rows-and-columns editing, the physical test, the cut list, the assembly and the checks.
- The design tree grows a **Weaves** section (`weave · Weave 8x6`); clicking it selects the panel and brings the Weave tab back (`treeEntrySelected: true`).
- The tab itself, the tree entry and the drawdown letters are all locked by `tests/koko-weave-ui.test.tsx`.
- **Zero console errors.**

### The native desktop build (Electron)

- The splash window is captured at 496 × 528 with the **supplied main logo**, the `koko wire works` wordmark and the live status line.
- The status line advances through the real stages — `Restoring your bench` → `Loading your techniques` → `Preparing the bench assistant` → `Preparing 3D tools` → `Your workbench is ready` — each one confirmed in the splash DOM.
- After the warm-up the only visible koko window is the main window at 1366 × 720: the **splash is closed before the main window is shown**.
- The main window at 1382 × 736 shows the **Weave** tab open on a woven panel: the chip, the folded **+ New weave** form, the panel name, the **U / D** grid, the legend, *Edit contents in 3D* and the placement; the status bar reads `OK: weave.generate` and the canvas draws the woven panel.
- A dev build can run beside the installed one without touching the maker's data: `KOKO_USER_DATA=<path>` moves the `userData` folder for that run.

### The command surface

Every advertised command was checked against the parser: the command-dock placeholders, every example in the guide and all four Create-menu commands (`ring`, `pendant`, `cuff`, `weave`) parse. The only "failures" in the command reference are the placeholder syntax text (`<curveId>`, `x1 y1 …`), which are not commands.

## 8. Tests added

| File | What it protects |
|---|---|
| `tests/koko-brand.test.ts` | the supplied logos are byte-identical, the ICO frames are valid, the `appId` and the publish repo are unchanged, `package.json` keeps its name, no dependency was added |
| `tests/koko-startup.test.ts` | the warm-up is single-flight and runs each task once, the stage order is `starting → library → assistant → geometry → ready`, a failing task is not fatal, the bridge is optional, the splash document uses only the local artwork, and the status is **not** gated on `isLoading()` |
| `tests/koko-shell-layout.test.ts` | the workspace is the containing block of the drawer panels, the floating overlay is clear of the command dock, and the shell rows and the overlay share one set of tokens |
| `tests/koko-workspace-ui.test.tsx` | the menus, the tabs and the canvas controls reach the same seams as before, and chrome state never mutates the document |
| `tests/koko-weave-ui.test.tsx` | the weaving controls own a tab, are reachable before the project has a weave, are not buried under the inspector sections, are listed in the design tree, show the interlacement in the weaving notation, and open when a panel is made from the Create menu |

`tests/e19-guide.test.tsx` and `tests/e29-assistant.test.ts` were updated to assert the new visible name rather than being weakened.
