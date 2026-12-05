# E24 gate — Groups and named wire sections

Status: **PASS.** The group model, the group commands, the group-aware selection, the group-aware manipulation and clipboard, the cut list grouped by named section, the Groups panel, the command-line verbs and the guide entries are shipped. A maker can now name the sections of a piece — *earring hook*, *stone frame*, *bail* — and move, copy, hide, lock and cut them as one unit.

## What shipped

- **Group model** (`src/domain/groups.ts`, `src/domain/objects.ts`): `GroupObject` = `{ type:'group', id, name, memberIds, childGroupIds, visible?, locked?, confidence }`. A group is a *document object* (not a sketch record), so it round-trips through save/load and through the command replay. `DomainObject` gained the `group` variant and `Feature.kind` gained `'group'` — the document schema stays `wireworks.project/0.1` (additive only).
- **Membership holds objects *and* curves** (`groupMemberRefs`): a member id resolves to a curve (the id lives in a sketch's curve table), to a component (stone, bead, resin, finding) or to another group. `groupCurveIds` and `groupComponentIds` split the two kinds, `namedWireSections` returns the groups that actually hold wire paths — a section without a curve is not a section yet.
- **Cycle-safe membership lookup** (`topLevelGroupOf`, `groupsOfEntity`): the lookup walks from an entity to its outermost group and visits every group at most once, so a cyclic membership cannot hang the canvas. `isEntityLocked` / `isEntityHidden` answer for an entity *through* its groups.
- **Commands** (`src/document/commands.ts`): `group.add`, `group.addMembers`, `group.removeMembers`, `group.rename`, `group.setVisible`, `group.setLocked`, `group.delete`, `group.transform`, `group.paste` — nine commands with deterministic id seeding (`grp_`, `feat_`, pasted curves `${idSeed}_cN`, pasted parts `${idSeed}_pN`, arc expansions `${idSeed}_xN`). Membership edits are **atomic one-command operations**: adding ten members to a section is one undo step.
- **`group.transform` moves a whole section in one command**: the matrix (`[a,b,c,d,tx,ty]`, column-major) is applied to every member — the wire paths (arcs are expanded into cubics when the matrix is not a similarity, and the new curves join the group) and the parts (their positions move). A singular matrix is refused.
- **`group.delete` removes only the grouping**: the members stay in the document, the child links of the parent groups are cleaned up and the feature record goes with the group. Deleting a *member* (a curve or a component) removes it from every group that holds it.
- **Group-aware selection** (`src/app/canvas/selection.ts`): a click inside a group selects the **top-level group**, shift toggles the group, a marquee expands every hit to its group and `Ctrl+A` selects the groups instead of the strands. A locked group is not selectable but stays visible.
- **Group-aware manipulation** (`src/app/arrange.ts`, `src/app/ArrangePanel.tsx`): `groupBBox` measures a section, `alignGroupDeltas` / `distributeGroupDeltas` align and distribute whole sections, and the Arrange panel dispatches `group.transform` for a selected group — one command, one undo step. An array of a section copies the whole section.
- **Group-aware clipboard** (`src/app/clipboard.ts`, `src/app/store.ts`): `collectClipboardGroup` takes a section as one piece (name, wire paths, parts, member order); copy/paste/duplicate/cut of a group go through `group.paste`, which rebuilds the curves, the parts and the name in one command.
- **Hidden groups leave the canvas** (`src/app/App.tsx`): a hidden section stays in the document but its wire paths and parts are not rendered; the section still shows in the *Sections* list, greyed out.
- **Cut list by named section** (`src/jig/cutList.ts`): `cutListBySection(project)` returns one entry per named section — the wire paths, the centreline length in mm, the bend count and the names of the parts the section uses. This is the E24 stub: E25 adds the trim allowance, the wrap consumption and the stock recommendation.
- **Groups panel** (`src/app/GroupPanel.tsx`, `src/app/panels/groupPanel.tsx`): a **registered** sidebar panel (invariant I13) that lists the sections of the piece with their members, groups the current selection in one click, and offers rename / lock / hide / delete. The feature tree grew a *Sections* list next to *Components*.
- **Command line** (`src/app/commandLine.ts`): `group add|rename|lock|unlock|hide|show|join|leave|delete` — every verb parses under `parseCommandLine` (invariant: every advertised command parses).
- **Guide** (`src/app/helpContent.ts`): the recipe *Name the sections of the piece* and the tool entry *Groups and named sections*.

## Scope completed

| Task | Status | Note |
|---|---|---|
| E24-T1 model | done | `src/domain/groups.ts` + `src/domain/objects.ts` — `GroupObject`, `DomainObject` union, `Feature.kind 'group'`, cycle-safe lookup |
| E24-T2 commands | done | `group.add|addMembers|removeMembers|rename|setVisible|setLocked|delete|transform|paste`; ids `grp_` / `feat_`; atomic one-command edits |
| E24-T3 selection | done | `src/app/canvas/selection.ts` — click → top-level group, shift toggle, marquee expansion, select-all expansion, locked groups skipped but visible |
| E24-T4 manipulation | done | `src/app/arrange.ts` + `src/app/ArrangePanel.tsx` — `groupBBox`, align/distribute of sections, `group.transform` for move/rotate/scale/mirror, section array |
| E24-T5 clipboard | done | `src/app/clipboard.ts` + `src/app/store.ts` — `collectClipboardGroup`, `group.paste`, copy/paste/duplicate/cut of a section |
| E24-T6 cut-list unit | done | `src/jig/cutList.ts` — the cut list is grouped by named section (centreline length, curve count, part names) |
| E24-T7 tests | done | `tests/e24-groups.test.ts` (40) + `tests/e24-groups-ui.test.tsx` (13) |
| E24-T8 gate + docs | done | this file, `docs/roadmap.md`, `README.md`, traceability REQ-085…088 |

## Evidence

```text
npm run typecheck  -> clean
npm test           -> Test Files 44 passed (44)  Tests 433 passed (433)
                       (was 42/380; +2 E24 files, +53 E24 tests)
npx vite build     -> ✓ built in 44.8s
```

New tests:

- `tests/e24-groups.test.ts` (40) — the model (a group is recognised, the feature record, the member resolution, the named sections, the top-level group, a nested group, lock/hide through the group, the validation errors: no name, a member twice, itself, the removal list of a section); the commands (the deterministic id, the members in the same command, an atomic membership edit, the duplicate-member refusal, the unknown-member refusal, removal, rename + the feature rename, lock/hide, delete keeps the members, the cleanup with a removed curve and a removed component, the one-command move of a section, the singular-matrix refusal, the one-command paste); the group-aware selection (click, shift, a locked group, marquee, select-all); the manipulation helpers (the box of a section, align, distribute); the cut list (the length, the parts); the clipboard, the replay equality and the command-line verbs.
- `tests/e24-groups-ui.test.tsx` (13) — the Groups panel (the list with the members, group the selection in one command, lock, hide, rename, delete keeps the members, the panel-registry registration, no spontaneous document change), the app (a click inside a group selects the group, the Arrange panel moves a whole group with one command) and the clipboard (copy a group as one piece, cut the members away with the grouping, paste the group and select it).

Browser verification on the running production build (`vite preview`, Chrome, zero console errors):

- `sketch Earring` → `line -7 0 7 0` → `line -7 6 7 6`, select the two paths in the feature tree and press *Group selection (2)*: the status bar reports `OK: group.add`, the Groups panel lists `Section 1` with both members and the *Sections* list shows `Section 1 · 2`;
- clicking a wire path of the section on the canvas selects the **group** (the group row in the panel is highlighted) — not the single strand;
- the Arrange panel *Move* with `dx = 20` reports `OK: group.transform` and both wire paths move together (the first path went from `6,0 13,0 20,0` to `26,0 33,0 40,0`); the console shows no errors.

## Defects found and fixed during the gate

- **A group could contain itself.** The first validation only checked the member list for duplicates; a group that listed its own id created a cycle in the membership lookup. The self-reference is now refused (`A group cannot contain itself`), and the lookup visits every group at most once, so a cycle can never hang the canvas.
- **A deleted member stayed in its group.** The first `curve.remove` spread the group record *after* `project.objects`, so the cleanup was overwritten by the old record and the group kept a dangling member id. The group record is now spread last (`Object.assign` for the component path), and two regression tests hold it (`drops a removed curve from the groups`, `drops a removed component from the groups`).
- **The selection still selected single strands.** The first wiring kept the old `applyClick` / `applyMarquee` / `selectAll` in the canvas, so a click inside a section selected one strand. The canvas now uses `applyClickWithGroups`, `applyMarqueeWithGroups` and `selectAllWithGroups`, and the store's `toggleEntitySelected` resolves the top-level group.
- **A hidden group was still drawn.** The visibility filter read only the curve's own `visible` flag. The canvas projection now drops every entity whose group is hidden (`isEntityHidden`), while the document keeps it.
- **`group.transform` left an arc behind.** An affine matrix that is not a similarity cannot be applied to an arc, so the arc is expanded into cubics — and the new curves were left out of the group. The expansion ids are now added to the group (`${idSeed}_xN`), so the section stays whole after a rotation.
- **The Groups panel crashed the build twice** on the first typecheck (`GroupObject` was imported from `../domain/groups` instead of `../domain/objects`, and the store's initial state was missing `clipboardGroup`). Both were fixed before the first test run.
- **A pasted group was not selected.** The paste path selected the *id seed* of the paste (`grp_paste_…`) instead of the id of the new group, so the selection pointed at nothing. The store now passes an explicit `groupId` and selects that.
- **A cut of a group left the members behind.** `cutSelection` dispatched `group.delete`, which removes the grouping only — the wires stayed on the canvas while the clipboard held the section. A cut now removes the members *and* the grouping (`groupMemberRemovals`), so a paste rebuilds the section. The panel's ✕ button keeps the grouping-only semantics (`group.delete`), and the Delete key on the canvas removes the whole section.

## Boundary

- Groups are **organisational, not transform-bearing** (v1 decision): a group has no transform of its own; `group.transform` writes the matrix into the members and leaves the group where it is.
- No true layers: the visibility of a group is a single flag for the whole section (the plan allows per-group visibility for v1).
- A relation that drives a member of a section wins over the section: the driver holds the truth (D1), so the next recompute re-derives the driven geometry and the `group.transform` of that member is overwritten. Move the *driver* instead, or detach the relation.
- The cut list of E24 is the **centreline** length. The trim allowance, the wrap consumption and the stock recommendation are E25 work (`src/jig/cutList.ts`).
- The app still runs the makeability engine of E22 in **advisory** mode; a group does not change the severity policy.

## E24 exit criteria

- [x] A typed, serialisable group model that round-trips through the document and the replay.
- [x] Membership edits are atomic one-command operations (one undo step).
- [x] Click selects the top-level group, shift toggles, the marquee expands to the groups, locked groups are not selectable but stay visible.
- [x] Moving a group moves its members in a single command.
- [x] Copy/paste/duplicate of a group preserves the membership and the name.
- [x] The cut list is grouped by named section.
- [x] Every advertised group command parses under `parseCommandLine` and is in the guide.
- [x] `npm run typecheck`, `npm test` and the production build are green.
- [x] A document replays to exactly the same project.
- [x] `docs/e24-groups-gate.md` written; traceability rows REQ-085…088 added.

## Not included

- E25 smart jig v2 — the jig planner, the peg roles, the bench-work rules and the full cut list are still ahead.
- E26 library recipes and E27 sketch-first input.
- True layers, transform inheritance and a nested-group tree in the UI (the model supports nesting; the panel lists the flat sections).
