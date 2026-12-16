# The tools of the app — a map for the assistant

The assistant uses this map to answer "where is that?" and "what does that do?"
without guessing. Everything here is the app as it is; when the app and this
map disagree, the app wins and the map is wrong.

## The canvas

- **Select** (V) — pick and drag; shift-click or marquee for more.
- **Pen** (P) — click to place the points of a path, click the start point
  again to close it.
- **Freehand** (F) — a gesture; it is stabilised and becomes a chain of
  editable Béziers in one command.
- **Pan** (H or space), **Knife** (K), **Shape** (R for a rectangle, E for an
  ellipse, …).
- **Underlay** — the picture under the sketch: its scale, its opacity, its
  lock, and the button that removes it.
- Guides (vertical/horizontal), snap, zoom, fit.

## The sidebar (left)

- **Design health** — the findings of the checks; a click selects the entity.
- **Groups** — the named sections; create one from the selection, rename, lock,
  hide, delete.
- **Library** — the built-in catalogue and the maker's own entries.
- **Jig** — the peg schedule, the operation sequence and the cut list of the
  jig.

## The inspector (right)

- **Project** — the name, the units and the tolerances.
- **Selection** — the wire diameter and the numbers of the selected curve.
- **Components** — the inspector of a stone, a bead, a resin region or a
  finding; every edit is a command.
- **Weave** — the parameters of a weave and the override layer.
- **Relations** — the intent: wrap, tangent, concentric, symmetric, offset,
  length.
- **The assistant** — the chat with the bench assistant.

## The task menus

- **File** — new or imported projects, project settings and project JSON.
- **Edit** — undo, redo, cut, copy, paste, duplicate, select all and delete.
- **Create** — sketches, exact geometry, products, components, strands and jigs.
- **Bench** — material, calibration, fixture, measurement, specimen, result and
  release workflows.
- **Export** — SVG, jig sheet, cut list, checklist, CSV, STL, DXF and STEP.

## The toolbar

Save, assistant, guide, the canvas tools and the 2D/3D view controls are
available beside the menus.

## The guide

The `?` button opens the guide: the five-minute start, the recipes, the tools,
the import and export, manufacturing, troubleshooting and the shortcuts.

## The three output kinds the maker will use

1. **The jig sheet** — the board at 1:1 with every drill coordinate.
2. **The cut list** — the wire every named section needs.
3. **The checklist** — the order of the work and the tools.

They are derived from the same jig and cut list the app shows, so the sheet and
the screen cannot disagree.
