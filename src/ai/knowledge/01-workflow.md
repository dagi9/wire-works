# The workflow of koko wire works

koko wire works is a production assistant for a **cold-connected wire jewellery**
maker: copper or silver wire, stones, beads, resin and bought findings. The app
does not decide what to make — it helps the maker make one thing well, and it
refuses to pretend that a number is measured when it is only predicted.

## The order of the work

1. **Sketch first.** A picture under the sketch (with a known scale), a freehand
   gesture or an imported SVG. The sketch is where the shape is found; it is not
   yet the bench sheet.
2. **Components.** Stones, beads, resin regions and findings are real objects in
   the document. A stone is not a decoration drawn on the canvas: it is a part
   the wire has to go around.
3. **Wire paths.** The wire is drawn on the sketch. A path is a run, a bend, a
   wrap, a corner or a free end — the app classifies it for you.
4. **Named sections.** A group ("earring hook", "stone frame", "bail") is the
   unit of the cut list and of the jig. Name the sections as you make them.
5. **Intent.** Parameters and relations hold the truth: a parameter drives a
   dimension, a relation derives one thing from another. The driver wins; the
   target follows.
6. **Checks.** The design-health pass measures the design against the rules of
   the workshop: bend radius, wire length, stone and bead clearance, joint
   access, resin confinement, collisions, symmetry.
7. **Jig.** The smart jig (v2) reads the design instead of sampling it: every
   wire is classified, every bend gets a peg sized from the radius the wire can
   hold in its temper, and the operation sequence is derived.
8. **Outputs.** The 1:1 jig sheet, the printable cut list, the printable assembly
   checklist. Every generated file is recorded in the export manifest.

## The rules that never bend

- **Millimetres and degrees.** Every length in the document is mm, every angle
  is degrees. There is no unit switch in the document.
- **Command-only mutations.** Every change to the document is a command in the
  log. That is why undo works, why a saved file replays to the same document,
  and why the assistant can work inside the app without being able to corrupt it.
- **Advisory mode.** The app ships in advisory mode: a check that *would* block
  is shown as a warning with its reason. Only a physically impossible state is
  worth a hard stop, and even then the maker decides.
- **Preview until proven.** Sketches, strands, weaves and generated products
  stay `Preview` until there is evidence (a physical test, a calibration).
  A heuristic is labelled `Heuristic` and a measurement is labelled `Measured`.
- **The metal decides.** The app predicts; the bench confirms. Every predicted
  number carries its confidence and a note that says what would make it measured.

## The project structure the app expects

```
project
├── components        stones, beads, resin, findings
├── sketches          the wire paths, grouped into named sections
├── parameters        the numbers the maker changes
├── relations         the intent: wrap, tangent, concentric, mirror, offset, length
├── checks            the findings of the design-health pass
├── jigs              the peg board of the piece
└── exports           the manifest of every generated file
```

## How to work in the app

Use the task menus and focused forms:

- **Create → Sketch…** starts a named sketch.
- **Create → Line… / Circle… / Arc… / Cubic curve…** opens an exact-geometry
  form where every value is visible before it is placed.
- **Create → Stone… / Bead… / Resin region… / Finding…** creates a real
  component with editable dimensions.
- **Create → Ring… / Pendant… / Cuff… / Weave…** opens a configuration form
  for a ready-made product.
- The **Library** tab inserts a catalogue part or opens **New entry…** for a
  maker-owned preset.
- The **Inspector** edits the selected curve, component or relation. Numeric
  fields commit on blur or Enter.
- The **Bench** tab records material, calibration, fixture, measurement,
  specimen, result and release evidence.
- The **Edit** menu provides Undo, Redo, Cut, Copy, Paste, Duplicate, Select all
  and Delete.

The assistant can follow the same GUI actions. It reads the document, searches
this knowledge and proposes a plain-language action. The maker approves or
dismisses it before anything changes.

## What the assistant may and may not do

The assistant lives **inside** the app. It can read the document, search the
knowledge of the app, and run the app's own commands. It cannot touch the
filesystem, run a shell, write code, or reach anything but the model API. Every
action it takes is a command in the log, so it can be undone like any other
change.

If the assistant proposes a change, the maker sees the action and its values in
plain language and can approve or dismiss it. When the maker asks for a tip,
the assistant answers from the knowledge of the app and the workshop rules — and
says when a number is a heuristic.
