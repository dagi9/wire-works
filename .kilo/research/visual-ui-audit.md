# Visual / UI design audit — koko wire works (current working tree)

Source: RESEARCHER-2 (explore role, read-only). PM transcribed from the agent report.
Audit target: working tree at v2.0.0 with the in-flight full-GUI conversion uncommitted.

## Verdict

Credible dark craft-tool foundation, but the workspace reads as a dense generic admin/IDE
panel rather than a premium jewellery CAD product. Worst problems: missing CSS variables
break dialog styling; the 322 px inspector contains multi-field rows that cannot fit; the
Weave panel relies on extensive inline styles and fixed widths. Header overflow has no real
solution; active/selection semantics use three different colours; focus and press states are
incomplete; the canvas palette is disconnected from the teal/pink brand system.

Direction: a restrained "digital jeweller's bench" — graphite surfaces, teal for interaction,
pink as identity, amber for selection, material-aware canvas colours, a real type/spacing scale,
reusable desktop controls.

## 1. Token inventory (actual values, src/app/styles.css:1-26)

`--bg #080a0b` · `--surface #0d1110` · `--surface-raised #141a18` · `--surface-hover #1b2321`
`--line #28322f` · `--text #f2f5f3` · `--muted #97a7a2` · `--accent #3fc2b2`
`--accent-strong #25a997` · `--pink #ed6e88` · `--danger #ff7b7b` · `--shadow-overlay` (only elevation)
`--radius-sm 6px` · `--radius 8px` · `--radius-lg 12px` · `--shell-header-h 64px` · `--shell-footer-h 32px`

### Broken token references (concrete visual defect)

- `var(--border)` — styles.css:483,489,498,511,518,523,525,528 (never declared → border removed)
- `var(--input-bg)` — styles.css:498,511,525 (never declared → transparent input background)

Repair: `--border` → `--line`, `--input-bg` → `--surface-raised`; better, introduce
`--border-control`, `--input-bg`, `--dialog-surface` explicitly.

### Typography

- Sans `Inter, "Segoe UI", system-ui` (styles.css:33); mono `Consolas` (styles.css:156,175,222,262).
  Inter is NOT bundled — effective UI font on Windows is usually Segoe UI.
- Scale is crowded: body 13px, most panel text 9–12px, panel h3 11px/650, tree 11px mono,
  library kind 9px. Weights 550/600/650/700 used ad hoc. Typography is not tokenized.

### Spacing / radii / motion

- Spacing values: 2,3,4,5,6,7,8,10,12,14,16,18,20,24px — near-4px but too many ad hoc increments.
- Radii: 3,4,6,8,12,999 — same semantic object gets different radii (buttons 6, dialogs 12, badge pill).
- One elevation token only (`--shadow-overlay`).
- Transitions only on buttons (0.12s); no pressed state; reduced-motion rule exists
  (styles.css:470-472) but splash spinner still rotates.

### Theming

Dark-only (`color-scheme: dark`, styles.css:2). No light theme, no semantic theme boundary —
a future light mode is disproportionately expensive without one.

### Three overlapping colour languages

1. Teal/pink brand interaction (chrome).
2. Cyan/gold/silver domain rendering — canvas bg `#0c0e12` (SketchView.tsx:1037,
   Viewport3D.tsx:284), wire cyan `#35c4dc`, gold `#e8b04b`, silver `#b8c6d1` (Viewport3D.tsx:301,400).
3. Yellow selection `#ffd166` (Viewport3D.tsx:301,400).

Canvas bg `#0c0e12` also differs from viewport bg `#050707` (styles.css:149); 2D grid green-grey vs
3D grid `#2a3b46`/`#1f232b` — three different grid languages.

## 2. Layout anatomy and problems

- **Header** (App.tsx:482-674; styles.css:65-107): 64px fixed; brand mark on a black rounded tile
  (`#000`, styles.css:73) weakens the supplied organic mark; File/Edit/Create/Bench/Export plus
  Save/Assistant/Guide all equally weighted; narrow-width strategy only changes column widths and
  hides the tagline (styles.css:451-469) — no collapse/compact mode; popovers not collision-aware
  (styles.css:94-100); Menu.tsx:42-67 has `role="menu"` but no `menuitem` roles, no arrow-key nav.
  Dead command-dock CSS remains at styles.css:109-123 with stale comments at :21-24.
- **Left rail** (App.tsx:676-854): fixed 290px; Design Health sits ABOVE the Design/Library/Bench
  tab bar (App.tsx:679-681) consuming up to 40% of sidebar height (styles.css:133); 92px fixed
  label columns (styles.css:221) and 4px gaps are too dense for 290px; no resize control;
  inconsistent long-text handling.
- **Canvas** (App.tsx:856-1136): 112px text tool rail permanently overlaying the canvas
  (styles.css:161-167) with no collapse; top-right toolbar grows unpredictably (flex-wrap,
  max-width min(68vw,780px)); tool rail and top-right bar can collide; coordinate readout is one
  non-wrapping line that can overlap the canvas (styles.css:153-157); 3D plane badge overlaps the
  readout (both bottom-left).
- **Right inspector** (App.tsx:1138-1225): fixed 322px — too narrow for the Weave panel, where
  X/Y/Z labels plus 72px inputs are packed into one row (weavePanel.tsx:1157-1211) against a 92px
  label column; inspector mixes `panel-section`, `panel-stack`, inline h3, `<details>` and inline
  styles; tabs have role/aria-selected but no aria-controls/tabpanel/roving tabindex.
- **Footer** (App.tsx:1228-1233): 32px; status may ellipsize with no severity indication; no
  autosave/units/selection/manufacturing-state readout; "command count" is developer jargon.
- **Assistant overlay** (AssistantPanel.tsx:362-403; styles.css:387-437): `position: fixed` with 10%
  insets — covers the side panels despite being documented as canvas-only; no focus trap/restore
  (unlike dialogs/Dialog.tsx:15-44); no scrim; rendered inside the inspector but escapes the viewport.
- **Dialogs**: shared Dialog has initial focus, Escape, focus trap and restore (good). Problems:
  undefined vars; title scrolls away (`.dialog-panel` owns scroll, styles.css:482-484); Help uses a
  separate overlay implementation without the shared focus trap (HelpPanel.tsx:143-188); layering
  z-indexes (help 50, assistant 40, dialogs 90) are undocumented.

## 3. Component consistency

- **Buttons**: variants default/.primary-action/.wide-action/.compact-action/.active/.primary are
  duplicated; `.danger-action` is referenced (dialogs/ProjectDialogs.tsx:102) but has NO CSS; no
  ghost/secondary/icon-only variants; no `:active` pressed state; hover puts a teal border on every
  button; glyphs (‹ › − + ? × ✓ → 🔒) substitute for an icon system — the lock emoji in App.tsx:818
  has a very different visual weight.
- **Inputs/selects**: native selects/checkboxes unstyled; no `accent-color`; inputs mix
  `--surface-raised` and the broken `--input-bg`; Weave panel hardcodes 72/90/190px widths; no
  shared invalid/hover state.
- **Tabs**: two implementations (`.panel-tabs` styles.css:134-144, `.help-tabs` :359-362), neither a
  complete ARIA tab pattern.
- **List rows**: five near-duplicate card styles (`.relation-row` :292-299, `.group-row` :302-310,
  `.library-entry` :321-332, `.design-health-item` :275-285, `.jig-peg` :336-340) + tree rows :242-253.
- **Badges**: pill Preview badge (:83-86), 3px assistant chip (:393), 9px library kind (:329),
  weave list buttons (weavePanel.tsx:806-821), inline yellow group selection (GroupPanel.tsx:107-115).
- **Forms**: duplicate `.warn`/`.muted`/`.error`/`.empty-note` declarations (styles.css:223-227 vs :504-507);
  global `h3` rule overridden selectively in dialogs/help.
- **Empty states**: mostly plain muted sentences (App.tsx:706,723,762-765,782-785,805-808,832,842;
  LibraryPanel.tsx:244; RelationPanel.tsx:190-192,256; GroupPanel.tsx:80-83) — mixed `.empty-note` vs
  inline colour, some with an action.
- **Scrollbars**: no styling; many nested scroll contexts (sidebar, health, library, pegs, assistant,
  inspector, dialog, help) with no visual separation.
- **Inline styles / one-offs**: largest concentration in `src/app/panels/weavePanel.tsx` (~1900 lines,
  ~100 inline-style occurrences, hardcoded #0c0e12/#7f8b9c/#35c4dc/#e8b04b/#243040/#14161b/#93a4b8/#8bf0b0);
  also App.tsx:501,505,714,737,768,811,836,846; ComponentInspector.tsx:390,421,424,433,437,451,481,495;
  CurveInspector.tsx:143,181,190; GroupPanel.tsx:81,110; RelationPanel.tsx:190,256; LibraryPanel.tsx:244.
- **Mojibake**: visible `â€¦` / `â†’` in App.tsx:500-553,764,832 — affects every Create/File menu item.

## 4. Brand identity

- Assets `public/brand/koko-main-logo.png`, `public/brand/koko-mark.png` are hash-pinned by
  tests/koko-brand.test.ts:19-23 — PROTECTED, do not recolour/resize/recompress.
- The mark is organic, wire-like, teal/pink — good identity, but the surrounding UI is rectangular
  and administrative, so the two do not feel like one product.
- Splash duplicates the wordmark (public/splash.html:51-53) and its CSS targets classes the markup
  does not use (`.wordmark .first`/`.rest` at :33-35 vs `koko <span>wire works</span>` at :52) —
  intended pink "koko" styling never applies.
- Splash spinner keeps rotating under reduced motion (:37-46).

## 5. Craft quality

- Text contrast is good: text ~17.9:1, muted ~7.9:1, teal ~8.7:1, pink ~6.5:1, warning ~13:1,
  success ~13.9:1 — AA/AAA. The real accessibility problem is control borders: `--line #28322f` on
  `--surface-raised` is ~1.34:1 and on `--surface` ~1.41:1 — below the 3:1 expected for a necessary
  control boundary (WCAG 1.4.11).
- Focus: 2px teal outline with 1px offset on buttons/inputs/selects/textareas/tabs (styles.css:46-49)
  — no focus-visible for summary/checkboxes/radio/links; no forced-colors mode; ring not tokenized.
- No universal pressed state; `.active` means tabs, tools and tree items at once; disabled = opacity .45.
- No motion communicates panel expansion, selection change, tool change or successful fab check.

## 6. Proposed design system (builders: use these values)

Principles: canvas is the product; one colour one meaning (teal = interaction/active tool,
pink = identity/direct manipulation, amber = selection, red/amber/green = health, copper/brass/
silver/resin = physical material); density via alignment not tiny text; panels are composed
surfaces; measurement + confidence are first-class; all chrome uses semantic tokens, only
physical materials stay theme-independent.

### Dark theme tokens

```
--color-canvas #0a0e10        --color-surface-0 #101517   --color-surface-1 #161c1f
--color-surface-2 #1d2528     --color-surface-3 #273135
--color-border #334044        --color-border-strong #64767a  --color-border-subtle #20292c
--color-text #f3f6f4          --color-text-muted #b6c2bf   --color-text-subtle #8e9c98
--color-accent #50d3c1        --color-accent-hover #38b7a7 --color-accent-pressed #259889
--color-accent-soft rgba(80,211,193,.12)
--color-brand-pink #f06c87    --color-brand-pink-soft rgba(240,108,135,.12)
--color-selection #f4c95d     --color-selection-soft rgba(244,201,93,.12)
--color-success #72d894 --color-warning #f2c14e --color-danger #ff7380 --color-info #65b9d1
--color-success-soft rgba(114,216,148,.10) --color-warning-soft rgba(242,193,78,.10)
--color-danger-soft rgba(255,115,128,.10)
--color-input-bg #131a1d      --color-input-bg-hover #192225
--color-focus #7deedd         --color-scrim rgba(4,7,8,.72)
--color-grid-minor #202b2e    --color-grid-major #334145   --color-grid-axis #4d827c
--color-material-copper #c77843 --color-material-brass #d7b35c --color-material-silver #b8c4c9
--color-material-steel #879fa8  --color-material-resin #79c8d1 --color-material-stone #d7dce8
```

### Light theme (`[data-theme="light"]`, optional, persisted, NOT auto from OS)

```
--color-canvas #eef1ee  --color-surface-0 #f6f7f4  --color-surface-1 #ffffff
--color-surface-2 #f1f3f0 --color-surface-3 #e5eae7
--color-border #c3ccc8 --color-border-strong #71807c --color-border-subtle #e0e5e2
--color-text #17201e --color-text-muted #4d5c58 --color-text-subtle #687672
--color-accent #087d72 --color-accent-hover #06655d --color-accent-pressed #064f49
--color-accent-soft rgba(8,125,114,.10)
--color-brand-pink #b93e5c --color-brand-pink-soft rgba(185,62,92,.09)
--color-selection #8a5d00 --color-selection-soft #fff0b8
--color-success #167a46 --color-warning #8a5a00 --color-danger #b4233c --color-info #176a80
--color-input-bg #ffffff --color-input-bg-hover #f3f5f2 --color-focus #006b61
--color-scrim rgba(26,32,30,.48)
--color-grid-minor #d6dcd8 --color-grid-major #bec8c3 --color-grid-axis #58a79b
```
Physical-material colours stay identical in both themes.

### Type / spacing / radius / elevation / motion

```
--font-sans "Inter Variable", Inter, "Segoe UI Variable", "Segoe UI", system-ui, sans-serif
--font-mono "Cascadia Mono", Consolas, ui-monospace, monospace
--text-2xs 10/14 --text-xs 11/16 --text-sm 12/18 --text-md 13/20 --text-lg 16/24
--text-xl 20/28 --text-2xl 24/32 --text-3xl 32/40
--weight-regular 400 --weight-medium 500 --weight-semibold 600 --weight-bold 700
--space-1 4 --space-2 8 --space-3 12 --space-4 16 --space-5 20 --space-6 24 --space-7 28
--space-8 32 --space-10 40 --space-12 48
--control-height-compact 28 --control-height 32 --control-height-comfortable 36
--radius-xs 4 --radius-sm 6 --radius-md 8 --radius-lg 12 --radius-xl 16 --radius-pill 999
--elevation-1 0 1px 2px rgba(0,0,0,.28) --elevation-2 0 8px 24px rgba(0,0,0,.34)
--elevation-3 0 24px 64px rgba(0,0,0,.52)
--duration-fast 80ms --duration-normal 140ms --duration-slow 220ms
--ease-standard cubic-bezier(.2,0,0,1)
```
10px is reserved for badges/metadata, never body or instructions. Panel content 12–13px.
Monospace only for measurements, IDs, coordinates, code. Panel rhythm: section gap 20–24px, row gap
8px, card padding 8–12px, dialog body gap 16px, label-to-control 4–6px.

### Focus / interaction states

```
:where(button,input,select,textarea,summary,[role=tab],[role=menuitem]):focus-visible {
  outline: 2px solid var(--color-focus); outline-offset: 2px; }
button:active:not(:disabled) { transform: translateY(1px); }
```
Neutral hover = surface lift (no teal border); pressed = stronger surface + inset highlight;
selected = amber text/border + indicator (not teal); disabled = reduced contrast but readable;
`accent-color: var(--color-accent)` for native checkboxes/radios.

### Component system

Button (default/primary/secondary/ghost/danger/icon; compact/default/comfortable), IconButton
(mandatory aria-label), TextInput, NumberInput, Select, Checkbox, Radio, Textarea, Field
(label/value/unit/hint/error), Tabs (full keyboard + ARIA), Menu (menuitem + arrow keys),
PanelSection (title/disclosure/actions/body), ListRow (title/metadata/status/selection/actions),
Badge (neutral/brand/selected/success/warning/danger), EmptyState (icon/title/explanation/one action),
StatusMessage, Dialog (shared focus/backdrop/sticky action footer), EmptyCanvasState,
Measurement (value/unit/confidence/manufacturing state), MaterialSwatch.

### Layout targets

Header 56px (compact 44px mode); footer 28px; left tool rail 48px ICON rail (not 112px text);
resizable left panel default 288px; resizable right inspector default 336px; canvas takes the rest;
floating view bar inside a shared workspace overlay container; inspector = accordion sections with
sticky headers; Weave panel split into composed sections.

## 7. Effort + implementation order

**S (quick wins):** fix undefined `--border`/`--input-bg`; remove dead command-dock CSS/comments;
add semantic input/border/focus tokens; stronger control border; normalize button variants
(alias layer first); add `:active` + `accent-color` + disabled treatment; styled scrollbars +
nested-scroll boundaries; fix mojibake in App.tsx; fix splash wordmark CSS/markup mismatch;
align 2D/3D background and grid colours.

**M:** split styles.css into token/base/component/shell files; 48px icon tool rail; responsive/
compact header; resizable side panels; restructure Weave panel into responsive sections; unify
relation/group/library/health list rows; assistant overlay workspace-contained + focus-trapped;
Help converted to shared overlay primitive; sticky dialog header/footer; measurement/confidence
visual components.

**L:** React primitive library (Button/Field/Tab/Menu/Badge); full light theme (must include canvas
and hardcoded SVG/3D colours); bundle a local variable font; Weave surface redesign; consistent
icon set; inspector IA redesign (context/properties/manufacturing/relations); replace header menu
model with action-bar model; saved workspace layouts + density preferences.

**Recommended order:** S repairs → S semantic tokens → M stylesheet split + control primitives →
M header/tool-rail/inspector/overlay fixes → M Weave + list-row refactor → L primitives + light
theme → L material/measurement/confidence visual language.

## 8. Correct shell contract now (important for the builders)

The DOM has exactly three shell rows — header, workspace, footer. There is NO command-dock
element; styles.css:109-118 is dead CSS. The contract must be:

```css
:root { --shell-header-h: 64px; --shell-footer-h: 32px; }
.app { display: grid; grid-template-rows: var(--shell-header-h) minmax(0,1fr) var(--shell-footer-h); height: 100%; }
.workspace { position: relative; }
.assistant-overlay { position: absolute; inset: 12px; }
```

Do NOT keep a zero-height `--shell-commandbar-h` token to satisfy a test — a dead shell row is
still a declared contract and will cause another positioning bug. The revised shell test should
assert: `.workspace` is the containing block; `.app` has header/flex/footer rows; NO
`--shell-commandbar-h` token or reference exists; `.assistant-overlay` is contained by the
workspace (`position: absolute` + `inset`); narrow drawers stay absolute within `.workspace` with
top/bottom constrained. The test should protect layout invariants, not the accidental existence of
a deleted row.

## 9. Regression risks

- tests/koko-shell-layout.test.ts reads raw CSS with exact string matching: `.workspace` must
  contain `position: relative`; `.assistant-overlay` must contain `inset`, `--shell-header-h`,
  `--shell-commandbar-h`, `--shell-footer-h`; `.app` must contain all three tokens; all three
  tokens must be declared as px; CSS after the exact string `@media (max-width: 940px)` must contain
  an absolutely positioned inspector with `top: 0` and `bottom: 0`. Renaming `.app`/`.workspace`/
  `.assistant-overlay`, changing the breakpoint string, or moving overlay styles to another file
  breaks it.
- tests/koko-brand.test.ts pins SHA-256 of both source PNGs, the ICO header + 7 frame sizes, the
  512x512 PNG icon, product/installer naming, index.html title, package description, the guide
  dialog name and heading, assistant/command-reference naming. Recolouring/resizing/recompressing
  the source PNGs fails it; regenerating the ICO with a different frame set fails it.
- tests/koko-workspace-ui.test.tsx:146-155 asserts the exact `left-closed`/`right-closed` workspace
  class names; :62-140 asserts accessible menu labels, tab names, tool labels and dialog names —
  preserve semantic names even when visual components change.
- tests/koko-startup.test.ts:117-121 asserts the exact splash logo path, `koko <span>wire works</span>`
  markup and `aria-live="polite"`.
- Guide + brand tests assert the exact heading `Learn koko wire works in five minutes`.
- Assistant tests assert `role="dialog"`, name `Bench assistant`, labels `Open the assistant wide`
  and `Close the wide assistant`.

## Final assessment

The codebase has the ingredients of a credible professional CAD product — distinctive brand
palette, dark canvas, task-oriented shell, focused dialogs, registered panel architecture,
domain-specific manufacturing content. Its visual weakness is not missing functionality; it is the
absence of a system that turns those capabilities into one coherent craft-tool language. The most
urgent visual work is not a redesign: it is repairing the broken token references, removing the
obsolete command-dock contract, establishing semantic tokens, and controlling the density and
overflow of the Weave/Inspector surfaces. Preserve the domain logic and the protected brand assets.
