# PM integration checklist — M3 and M4 (PM-owned, no builder edits)

Binding plan: `.kilo/plans/pm-approved-plan.md`. Todos: `.kilo/plans/roadmap-and-worker-todos.md`.
Gate format: `.kilo/plans/tracker-a-quality-gates.md` section 2.

## Integration order

M0 (green baseline) -> M1 (functional core) + M2 (visual foundation) in parallel -> M3 (shell,
onboarding, accessibility) -> M4 (Weave surface + release-ready increment).

Integration is PM-owned: after each milestone, the PM (not a builder) confirms the merge of the two
builders' work is coherent before the next milestone opens.

## M3 integration checklist (shell, onboarding, accessibility — O5 + O6)

Overlay and focus:
- [ ] Wide assistant overlay is contained by `.workspace` (never covers header/footer) and traps focus.
- [ ] Focus returns to the opener on close for assistant, Help and every dialog.
- [ ] Escape closes the assistant overlay and Help; Help uses the shared overlay behaviour.
- [ ] Protected names intact: `role="dialog"`, `Bench assistant`, `Open the assistant wide`,
      `Close the wide assistant`, heading `Learn koko wire works in five minutes`.
- [ ] `.assistant-overlay` no longer references `--shell-commandbar-h`; no `.commandbar`/`.command-input`
      rules anywhere in `src/app/styles.css` or `src/app/styles/**`.

Keyboard completeness:
- [ ] Menu children expose `role="menuitem"`; Arrow/Home/End navigation works; focus is visible.
- [ ] Tabs expose `aria-controls` + matching `tabpanel`, with roving `tabindex` and arrow navigation.
- [ ] No keyboard trap outside a deliberate modal; no focus loss on panel/tab switch.

Layout:
- [ ] Three shell rows hold at 1366px and at the narrow breakpoint.
- [ ] Workspace classes `left-closed` / `right-closed` unchanged.
- [ ] Canvas fills the free space; tool rail, floating view bar and readout do not overlap each other.
- [ ] Reduced-motion honoured; no animation-only meaning.

Feedback and states:
- [ ] First-run guidance appears for a new project and names the next action.
- [ ] Every empty state names a concrete next action (no bare "nothing here").
- [ ] Status feedback is severity-coded (neutral/success/warning/danger) and human-readable.
- [ ] Save/autosave state is visible; the footer no longer presents developer jargon as the only metric.
- [ ] The shortcut sheet (`?`) matches the real key map.

## M4 integration checklist (Weave surface + release-ready increment)

Weave:
- [ ] Surface-only cleanup: inline styles and fixed widths reduced, no Weave IA redesign.
- [ ] Weave commands and behaviour unchanged (compare command sequence before/after on a fixed script).
- [ ] One committed Weave numeric edit = one command = one undo.

A1 compatibility (accepted schema exception):
- [ ] Old projects and autosaves load unchanged.
- [ ] Convert / warp / base-edit commands replay deterministically.
- [ ] Owned embedded sketches are deleted with their weave and excluded from cut lists, jig, exports
      and the object tree (check `src/app/dialogs/ProjectDialogs.tsx:150` and `src/app/clipboard.ts:24-46`).
- [ ] No schema expansion beyond the accepted additive fields.

Release evidence:
- [ ] `npm run typecheck`, bounded full `npm test`, `npm run build`, `npm run desktop:pack` all green.
- [ ] Installer smoke: assets present, app launches, brand assets byte-identical to the protected PNGs.
- [ ] Maker flow completes end to end at desktop and narrow widths: create, edit, save/reload,
      undo/redo, export, release-labelling — with no command syntax visible anywhere.
- [ ] Bundle warning disposition recorded (main chunk 1.56 MB raw, 3D chunk 982 kB raw, both >500 kB).
- [ ] No commits, tags, releases or pushes — the tree stays a reviewed working-tree change.

## PM pause triggers (any one pauses the round)

1. A test suite that is nondeterministic, stalls, or loses honest timing margin.
2. Protected-contract drift or schema expansion beyond A1.
3. Scope-cap breach (full Weave IA, primitive library, light theme, new geometry/manufacturing).
4. Hot-file conflict, overwritten owner state, or an unresolved patch request.
5. Missing packaging, maker-flow, full-gate or warning evidence for a release claim.

## PM decision log

- 2026-12-15: Plan approved with amendments A1 (bounded schema exception), A2 (wider M0),
  A3 (mojibake/CLI-remnant ownership to Builder 1).
- 2026-12-15: Builder 2's SketchView token patch request approved and assigned to Builder 1.
- 2026-12-15: Unpartitioned files assigned (actionPresentation, export/**, features/weave/**,
  geometry/** -> Builder 1); `index.html` PM-only.
- 2026-12-15: Tracker 1's independent gate run sequenced after Builder 1's test runs, because
  concurrent runs caused the class-D/E timeout failures.
