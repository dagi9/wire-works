# Functional + UX audit — koko wire works (current working tree)

Source: RESEARCHER-1 (explore role, read-only). PM transcribed from the agent report.
Audit target: working tree at v2.0.0 with the in-flight full-GUI conversion uncommitted.

## Verdict

**Not ready to ship.** The GUI conversion is substantial, but two release blockers and
several plan-compliance gaps remain.

## P0 blockers

1. **Packaging assets are missing**
   - Deleted: `build/icon.ico`, `build/icon.png`
   - Required by `electron-builder.yml:9-10,21`
   - Breaks the brand gate and Windows installer packaging.

2. **Library dialogs are not connected**
   - `src/app/App.tsx:443-453` omits `openDialog` from `panelContext`.
   - The panel contract expects it at `src/app/panels/registry.ts:36-37`.
   - `src/app/panels/libraryPanel.tsx:18-19` therefore cannot configure insertion or open custom-entry creation.
   - Effect: **Insert** immediately uses defaults; **New entry…** stays disabled.

## Highest-priority P1 findings

- User-facing CLI remnants remain in:
  - `src/app/SketchView.tsx:1337`
  - `src/app/App.tsx:346,401`
  - `src/ai/knowledge/01-workflow.md:61-65`
  - `src/ai/knowledge/08-troubleshooting.md:7-9`
  - `src/ai/knowledge/09-the-app.md:40-43`
  - `src/ai/knowledge/10-boundaries.md:24-28`
- Edit menu omits **Select all** and **Delete**, although shortcuts exist in `SketchView.tsx:375-433`.
- Bench menu does not expose material, calibration, fixture, measurement, specimen, result and release actions; they are hidden inside the Bench workspace.
- Inspector split only supports the midpoint at `src/app/CurveInspector.tsx:182-187`; arbitrary numeric splitting is missing.
- Existing relation values cannot be edited; the relation panel only supports creation and removal.
- Component and Weave numeric fields dispatch changes during typing, producing excessive undo steps.
- Menu keyboard semantics incomplete: no Arrow/Home/End navigation; child items lack `menuitem` roles.
- Project Settings can generate two document commands for one submit, weakening one-action/one-undo behaviour.

## Strong implemented areas

- Accessible shared dialog primitive with focus trapping and return focus.
- Typed dialog requests and centralized dialog host.
- Project settings and parameter forms.
- Sketch, mirror, strand and exact-geometry forms.
- Product, component and jig creation forms.
- Group membership add/remove controls.
- Full Bench material, calibration, fixture, measurement, specimen, result and release workflow.
- Structured, non-mutating Guide actions.
- Human-readable assistant approvals and activity presentation.
- Extensive dedicated Weave interface.

## Recommended order

1. Restore the missing packaging icons.
2. Pass `openDialog` into `panelContext`.
3. Update obsolete shell/workspace/Weave tests and rerun typecheck, tests, build, packaging.
4. Remove all visible CLI guidance.
5. Complete Edit/Bench menus, arbitrary splitting and relation editing.
6. Draft/commit numeric inspector edits (one undo step per edit).
7. Improve menu keyboard navigation.
8. Update README, AI knowledge, stale CSS and configuration.
