# The actions of the app

Every maker action is available through the app's menus, forms, panels and
inspector. The assistant can propose the same actions, but the maker sees them
in plain language and approves them before anything changes.

## The project

- **File → Project settings…** changes the project name and tolerances in one
  saved action.
- **Create → Sketch…** starts a named sketch and makes it active.
- The Design panel renames, groups, locks, hides and removes sketches.

## Drawing the wire

- **Create → Line… / Circle… / Arc… / Cubic curve…** opens an exact-geometry
  form where every value is visible before it is placed.
- The Shape tool creates rectangles, ellipses, polygons and stars.
- Select a curve to edit its coordinates, radius, wire diameter and split
  position in the Inspector.
- **Create → Strand…** turns the selected wire into a strand feature.
- The Edit menu provides cut, copy, paste, duplicate, select all and delete.

## Sketch-first input

- The Inspector's underlay controls set the picture's scale, opacity, lock and
  origin, or remove it.
- The Freehand tool turns a gesture into one chain of editable Bézier curves.
- The component inspector can trace a curve or a set of points into an editable
  component outline.

## The parts of the piece

- **Create → Stone… / Bead… / Resin region… / Finding…** creates a real
  component with editable dimensions.
- The component inspector changes size, position, material and stone, bead or
  finding details.
- The Inspector removes the selected component.

## Named sections

- The Groups panel creates a named section from the current selection.
- It can rename, lock, hide and remove a group, and it can add or remove its
  members without deleting the members themselves.

## Intent

- The Parameters panel adds named expressions, changes them and removes them.
- The Relations panel creates wrap, tangent, concentric, mirror, offset and
  equal-length relations.
- Select an existing relation to change its value in the Inspector, enable or
  disable it, or remove it.

## The toolbox

- The Library panel lists built-in parts and techniques alongside the maker's
  own entries.
- **New entry…** saves a maker-owned preset.
- **Insert** opens a configuration form for the selected library entry. A
  technique is inserted as a named wire section because the cut list and jig
  work per section.

## The jig and the bench

- **Create → Jig…** builds the peg board, operation sequence and cut list.
- **Create → Ring… / Pendant… / Cuff…** opens the product configuration form.
- **Bench → Material batch… / Calibration set… / Fixture… / Measurement… /
  Specimen… / Result… / Release…** opens the corresponding focused record
  form.
- The Bench panel shows materials, calibrations, fixtures, measurements,
  specimens, results and release evidence.

## The weave

- **Create → Weave…** opens the form for a woven panel, twisted cord or
  whip-stitch.
- The Weave panel changes a recipe, records hand-made edits and resets those
  edits.
- A woven panel can be bound to a material batch or removed from the project.

## The exports

The exports are buttons: **Export JSON** (the project master), **Export SVG
1:1**, **Export jig sheet** (the board at its real size with every drill
coordinate), **Export cut list** (printable, per named section), **Export
checklist** (printable, the order of the work), **Export peg CSV** (for
machines), plus DXF, STEP AP242, STL and the weave cut list.
