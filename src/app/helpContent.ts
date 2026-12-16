import type { DialogRequest } from './dialogs/types';

export type HelpTabId =
  | 'quick-start'
  | 'recipes'
  | 'tools'
  | 'import-export'
  | 'manufacturing'
  | 'troubleshooting'
  | 'shortcuts';

export type GuideAction =
  | { label: string; target: 'dialog'; request: DialogRequest }
  | { label: string; target: 'tool'; tool: 'select' | 'pen' | 'freehand' | 'pan'; shape?: 'rect' | 'star' }
  | { label: string; target: 'workspace'; area: 'design' | 'library' | 'bench' | 'inspector' | 'weave' };

export interface GuideEntry {
  id: string;
  title: string;
  body: string;
  bullets?: string[];
  actions?: GuideAction[];
  warning?: string;
}

export interface GuideSection {
  id: HelpTabId;
  label: string;
  intro: string;
  entries: GuideEntry[];
}

export const QUICK_START_STEPS: GuideEntry[] = [
  {
    id: 'start-sketch',
    title: '1. Give the piece a named sketch',
    body: 'A sketch is the editable 2D profile that later becomes a strand. Start with a name you will recognise in the feature tree.',
    actions: [{ label: 'Open new sketch form', target: 'dialog', request: { kind: 'sketch', values: { name: 'Earring' } } }]
  },
  {
    id: 'draw-profile',
    title: '2. Draw the profile',
    body: 'Use the pen for free-form curves, or the shape tools for exact geometry. Click for a corner, drag for a smooth cubic. Alt breaks handle symmetry for a cusp.',
    actions: [
      { label: 'Try a starter circle form', target: 'dialog', request: { kind: 'geometry', geometry: 'circle', values: { cx: 0, cy: 0, r: 9 } } },
      { label: 'Try a five-point star form', target: 'dialog', request: { kind: 'geometry', geometry: 'star', values: { cx: 0, cy: 0, r: 8, rInner: 3.2, points: 5 } } }
    ]
  },
  {
    id: 'edit-profile',
    title: '3. Refine the wire path',
    body: 'V selects, K splits at the clicked point, R/E/N/S switch shape tools. Drag anchors or handles directly, or use the inspector for exact numbers. G toggles snapping; Guide V/H place reference guides.'
  },
  {
    id: 'set-wire',
    title: '4. Set the wire diameter',
    body: 'Select a curve and enter its diameter in the inspector. A per-curve override is useful when a pendant has a frame and a decorative accent; clear it to inherit the project wire parameter.'
  },
  {
    id: 'make-strand',
    title: '5. Turn the drawing into a strand',
    body: 'Select the curves that should become one continuous wire, then press Make strand from selection. The selection is copied into a new sketch and wrapped as a strand, leaving the original sketch intact for edits.',
    actions: [{ label: 'Open make-strand form', target: 'dialog', request: { kind: 'strand', selection: true, values: { name: 'Selection' } } }]
  },
  {
    id: 'weave-convert',
    title: '6. Convert curves to woven object',
    body: 'Selected closed curves become the master outline of a woven smart object. The object stores editable sketches (master and base wires) that can be warped, pulled and reshaped while the weave updates automatically.',
    actions: [{ label: 'Convert to woven object', target: 'dialog', request: { kind: 'weave-convert', selection: true, values: { name: 'Woven object' } } }]
  },
  {
    id: 'save-export',
    title: '6. Keep a replayable file',
    body: 'Use Export project JSON as the source of truth. SVG is for 1:1 printing, STEP/STL are for downstream CAD/printing, and CSV is the jig/peg schedule. Exporting never changes the confidence label.'
  },
  {
    id: 'validate',
    title: '7. Treat the result as Preview first',
    body: 'A generated body or a clean export is not proof it will survive forming. Add the material batch and calibration, then make a physical specimen before requesting ManufacturingValidated.',
    actions: [{ label: 'Open Bench materials', target: 'workspace', area: 'bench' }]
  }
];

export const HELP_SECTIONS: GuideSection[] = [
  {
    id: 'quick-start',
    label: 'Quick Start',
    intro: 'From an empty project to a first printable, replayable wire design.',
    entries: QUICK_START_STEPS
  },
  {
    id: 'recipes',
    label: 'Recipes',
    intro: 'Small starting points. Each Try it button opens the matching form with sensible values; nothing changes until you confirm the form.',
    entries: [
      {
        id: 'recipe-hoop',
        title: 'Simple hoop earring',
        body: 'Create the sketch, add a circle, wrap it as a strand. Select the strand afterwards and enter the wire diameter in the inspector.',
        actions: [
          { label: 'Hoop sketch form', target: 'dialog', request: { kind: 'sketch', values: { name: 'Hoop' } } },
          { label: '36 mm hoop circle', target: 'dialog', request: { kind: 'geometry', geometry: 'circle', values: { cx: 0, cy: 0, r: 18 } } },
          { label: 'Wrap active sketch as strand', target: 'dialog', request: { kind: 'strand', values: { name: 'Hoop' } } }
        ]
      },
      {
        id: 'recipe-starburst',
        title: 'Starburst pendant',
        body: 'A five-point star gives a compact pendant blank. Draw it, select it, then use Arrange → radial array for satellites or Export SVG for a cutting template.',
        actions: [
          { label: 'Starburst sketch form', target: 'dialog', request: { kind: 'sketch', values: { name: 'Starburst' } } },
          { label: 'Five-point star form', target: 'dialog', request: { kind: 'geometry', geometry: 'star', values: { cx: 0, cy: 0, r: 11, rInner: 4.4, points: 5 } } }
        ]
      },
      {
        id: 'recipe-pendant-frame',
        title: 'Rounded pendant frame',
        body: 'Start with a rectangle, add an inner accent, select the outer rectangle and use Fillet for soft corners. Wire predictions appear as soon as a curve is selected.',
        actions: [
          { label: 'Outer rectangle form', target: 'dialog', request: { kind: 'geometry', geometry: 'rect', values: { cx: 0, cy: 0, w: 30, h: 18 } } },
          { label: 'Inner accent form', target: 'dialog', request: { kind: 'geometry', geometry: 'rect', values: { cx: 0, cy: 0, w: 18, h: 8 } } }
        ]
      },
      {
        id: 'recipe-ring',
        title: 'Parametric ring',
        body: 'The generator creates the finger ring and optional jig. Set the finger and wire values in the creation form; the project remains replayable.',
        warning: 'Generated rings are Preview until a measured mandrel and a physical ring agree.',
        actions: [{ label: 'Open ring form', target: 'dialog', request: { kind: 'product', product: 'ring', values: { finger: 17, wire: 0.8, jig: true } } }]
      },
      {
        id: 'recipe-cuff',
        title: 'Cuff bracelet',
        body: 'The cuff form creates the stock, opening, jig and metadata in one action. Set the wrist and opening values before confirming.',
        warning: 'Use a padded mandrel for spring-hard wire; never release it from the jig before checking the spring.',
        actions: [{ label: 'Open cuff form', target: 'dialog', request: { kind: 'product', product: 'cuff', values: { wrist: 60, wire: 0.8, gapDeg: 45, jig: true } } }]
      },
      {
        id: 'recipe-smart-jig',
        title: 'Smart jig for the piece',
        body: 'The smart jig reads the design: it reads every named section, classifies the wire (run, bend, wrap, free end), sizes every peg from the bend radius and the temper of the wire, and adds the bench work that does not belong on the board — closing a jump ring, wrapping a stone, attaching an earring hook. The operation sequence and the cut list are derived from that.',
        warning: 'The peg sizes and the bench steps are heuristics. Make a test piece before you trust a tight bend.',
        actions: [{ label: 'Open smart jig form', target: 'dialog', request: { kind: 'jig', values: { mode: 'v2', wire: 0.8, radius: 1.6 } } }]
      },
      {
        id: 'recipe-weave',
        title: 'Woven panel, twisted cord or whip-stitch',
        body: 'The Weave tab builds three techniques from the same recipe: a woven panel of foundation wires with a weaving wire that dives over and under them, a twisted cord of strands laid around each other, and a whip-stitch of a wire coiled around a core. Every one of them is checked against the wire: a bend that is too tight, a lay that is too steep and a coil that cannot fit are refused with the fix. The panel shows the cut list, the assembly steps and the quantities you can measure on the bench; nothing is called validated until a test piece confirms it.',
        actions: [{ label: 'Open Weave', target: 'workspace', area: 'weave' }]
      },
      {
        id: 'recipe-weave-3d',
        title: 'Move the panel, then step inside it',
        body: 'A woven panel is one object in the project, like a smart object in a picture: it moves and turns as a whole (X, Y, Z in millimetres, three turns in degrees) and it keeps its own size — a scale would change the length of every wire in it, so the size stays a recipe. Edit contents in 3D opens the panel on its own: the foundation wires and the weaving wire become separate objects again. Click a wire and drag the gizmo to move it, grab a yellow handle and pull one spot of the wire up or over. These hand-made edits are saved with the panel, survive a change of the recipe and are undone by Reset hand edits; the cut list follows them, and a wire shaped by hand is marked as no longer guaranteed by the solver.',
        warning: 'A wire you shape by hand has to be made and tested by hand too: the bend rules of the solver no longer say that it can be formed.',
        actions: [{ label: 'Open Weave', target: 'workspace', area: 'weave' }]
      },
      {
        id: 'recipe-components',
        title: 'Design with stones, beads, resin and findings',
        body: 'Add the physical parts first, then draw the wire around them. Components render as ghost shapes under the wire; click one to edit its dimensions in the inspector. Sizes are millimetres: stone width, height and depth; bead outer and hole diameter; resin cavity width, height and depth.',
        actions: [
          { label: 'Stone form', target: 'dialog', request: { kind: 'component', component: 'stone', values: { widthMm: 8, heightMm: 6, depthMm: 3, name: 'Amethyst' } } },
          { label: 'Bead form', target: 'dialog', request: { kind: 'component', component: 'bead', values: { outerDiameterMm: 4, holeDiameterMm: 1, material: 'Amber' } } },
          { label: 'Finding form', target: 'dialog', request: { kind: 'component', component: 'finding', values: { findingType: 'jump-ring' } } },
          { label: 'Resin form', target: 'dialog', request: { kind: 'component', component: 'resin', values: { widthMm: 20, heightMm: 14, depthMm: 3, name: 'Backdrop' } } }
        ]
      },
      {
        id: 'recipe-sections',
        title: 'Name the sections of the piece',
        body: 'A group is a named set of wire paths and parts: "earring hook", "stone frame", "bail". Select the paths of one section and group them in the Groups panel; the section then moves, copies and cuts as one unit, and the cut list is grouped by section. A locked section cannot be selected by accident; a hidden section stays in the document but leaves the canvas.',
        actions: [{ label: 'Go to selection and groups', target: 'workspace', area: 'design' }]
      },
      {
        id: 'recipe-relations',
        title: 'Derive the wire from the part',
        body: 'A relation makes one thing follow another. Select a stone and a wire path, then use the Relations panel in the inspector to wrap the wire around the stone: the path is re-derived as real straights and arcs at wire radius plus clearance. Change the stone and the frame follows. The relation options let you set the wire diameter, clearance, corner radius and offset distance.',
        actions: [{ label: 'Open inspector relations', target: 'workspace', area: 'inspector' }]
      },
      {
        id: 'recipe-parameters',
        title: 'Drive a family from a parameter',
        body: 'Bind a stone dimension to a project parameter (the "Driven by" rows of the component inspector) and the whole family follows: the wire that wraps the stone is re-derived when the parameter changes. Use the Project parameters form to add, change or remove parameters.',
        actions: [{ label: 'Open parameters form', target: 'dialog', request: { kind: 'parameters' } }]
      },
      {
        id: 'recipe-toolbox',
        title: 'The toolbox: parts and techniques',
        body: 'The Library panel is the maker\'s toolbox: the parts they own, the catalogue and the techniques they use again and again. An entry holds the numbers of a part, so what you insert is a live object you can still edit — not a frozen shape. A technique inserts real components, real wire paths and the relations that keep the wire on the part, as one named section. Your own parts are kept in the library file and are there again in the next document.',
        warning: 'The catalogue is guidance, not certification: measure your own stock before you trust a bore or a bend radius.',
        actions: [{ label: 'Open Library', target: 'workspace', area: 'library' }]
      },
      {
        id: 'recipe-sketch-first',
        title: 'Start from a sketch',
        body: 'Put a photo or a drawing under the canvas (Reference in the canvas toolbar) and set its scale in millimetres per pixel: the picture and the drawing then agree. Draw free with the Freehand tool (F) — the gesture is stabilised and fitted into smooth Bézier curves you can still edit, and it arrives in one undo step. A silhouette can be traced into a component: select a drawn shape and the component together, then use Trace in the component inspector — the traced outline is editable curve data, not a frozen bitmap shape.',
        warning: 'A traced outline follows what the picture shows, not what the part is: measure the stone before you trust the seat.',
        actions: [{ label: 'Select freehand tool', target: 'tool', tool: 'freehand' }]
      },
      {
        id: 'recipe-pair',
        title: 'Mirrored matching pair',
        body: 'Finish one half of a design, keep it as the active sketch, then create the mirrored counterpart. The mirrored sketch is independent and can be edited without changing the original.',
        actions: [{ label: 'Open mirror sketch form', target: 'dialog', request: { kind: 'mirror-sketch' } }]
      },
      {
        id: 'recipe-svg',
        title: 'Trace a supplied SVG',
        body: 'Use File → Import SVG for logos and technical drawings. Circles stay arcs, cubic paths stay cubics, and one file becomes one sketch. Select the imported curves afterwards and make a strand.'
      },
      {
        id: 'recipe-clean',
        title: 'Clean up stray geometry',
        body: 'Select all with Ctrl+A, then hide supporting construction curves from the sidebar instead of deleting them until the design is approved.',
        actions: [{ label: 'Select tool', target: 'tool', tool: 'select' }]
      }
    ]
  },
  {
    id: 'tools',
    label: 'Tools & editing',
    intro: 'What each tool is for, and the sharp edges worth knowing.',
    entries: [
      { id: 'tool-select', title: 'Select (V)', body: 'Click one curve. Shift-click toggles more. Drag empty canvas for a marquee; Esc or a click in empty space clears the selection.' },
      { id: 'tool-pen', title: 'Pen (P)', body: 'Click for a corner point; click-drag for a smooth cubic with mirrored handles. Alt breaks symmetry; Enter or Esc finishes. Snap to endpoints before connecting.' },
      { id: 'tool-freehand', title: 'Freehand (F)', body: 'Drag a gesture and it becomes a smooth editable curve: the trail is stabilised (the tremor goes, the stroke stays within a documented tolerance of your hand) and fitted into centripetal Béziers. The whole gesture is one undo step.' },
      { id: 'tool-knife', title: 'Knife (K)', body: 'Click a curve away from its endpoints to split it. Lines and arcs use an exact projection; cubics use a refined nearest-point search.' },
      { id: 'tool-shapes', title: 'Shape tools (R/E/N/S)', body: 'Drag to size a rectangle or ellipse. Polygon/star are anchored at the centre and drag outward. A tiny drag places a default 20 mm shape.' },
      { id: 'tool-snap', title: 'Snapping (G)', body: 'Snapping prioritises endpoints, midpoints, arc centres, guides, then grid. It is a drawing aid, not a constraint solver; numeric fields remain the source of exact intent.' },
      { id: 'tool-guides', title: 'Guides', body: 'Guide V and Guide H arm placement; click to drop a guide. Right-click a guide to remove it. Guides snap and never export or print.' },
      { id: 'tool-arrange', title: 'Arrange panel', body: 'Move, rotate, scale, flip, align, distribute, array, offset, fillet and split. Arcs survive similarity transforms. Fillet is intentionally limited to two lines; offset is limited to lines/arcs.' },
      { id: 'tool-visibility', title: 'Curve visibility', body: 'Hide construction or failed-layout curves from the canvas and 3D view without deleting them. They remain in the project and its JSON export for audit; Show restores them.' },
      { id: 'tool-components', title: 'Components (stones, beads, resin, findings)', body: 'Components are the physical parts the wire works around. They are drawn as ghost shapes under the wire, can be selected on canvas or in the sidebar, and every edit is a replayable action. Invalid values are rejected in the inspector instead of being clamped. Bead bores, stone seats and resin cavities are checked against the wire in the design-health pass.' },
      { id: 'tool-relations', title: 'Relations (design intent)', body: 'A relation derives one thing from another: wrap a wire around a stone, keep a wire tangent to a part, make two parts concentric, mirror a path, offset a path or match two lengths. The driver holds the truth; the target follows it. Cyclic relations are rejected, and a relation that drives a deleted part goes with it. Bind a dimension to a parameter and the whole family updates in one action.' },
      { id: 'tool-groups', title: 'Groups and named sections', body: 'A group names a set of wire paths and parts — the sections of a piece ("earring hook", "stone frame", "bail"). A click inside a group selects the whole group, the group moves and copies as one unit, and the cut list is grouped by section. Lock a section while you work on it, hide a section while you work on another one, and delete a group when you only want to drop the grouping — the members stay in the document.' },
      { id: 'tool-smart-jig', title: 'Smart jig (v2)', body: 'The smart jig reads the design instead of sampling it. It classifies every wire (run, bend, wrap, free end), reads the radius and the sweep of every bend, sizes every peg from the radius the wire can hold in its temper, makes a wrap post at least six wire diameters, seats the stones and the beads on a mandrel and tells you which work is hand work: closing a jump ring, wrapping a stone, attaching a finding. The peg schedule, the operation sequence and the cut list are derived from that; the bench steps carry the Heuristic label and the maker can switch them off.' },
      { id: 'tool-bench-outputs', title: 'The bench outputs', body: 'Three printable files come out of the design: the 1:1 jig sheet with every drill coordinate, the cut list with the wire every named section needs, and the assembly checklist with the order of the work and the tools. All three are derived from the same jig and cut list the app shows, and every one of them is recorded in the export manifest.' },
      { id: 'tool-library', title: 'Library and technique toolbox', body: 'The Library panel holds the parts the maker owns and the twelve techniques of the workshop. Entries are parametric: they carry numbers (width, bore, gauge, length), so an inserted stone, bead or finding is still editable and still checked. A technique — bezel stone, prong stone, wrapped stone, bail, bead on a head pin, eye-pin loop, jump ring, coil, spiral, ear wire, cuff, finger ring — inserts components, wire paths and relations as one named section. Your own parts are saved in the library file (the user-data folder in the desktop app, localStorage in the browser) and come back in every new document.' },
      { id: 'tool-3d', title: '3D inspector', body: 'The 3D viewport shows the XY plane at z=0. Use it to inspect proportion and select curves. It is not a solid-body designer; authored geometry remains the 2D sketch.' },
      { id: 'tool-clipboard', title: 'Clipboard', body: 'Ctrl+C/X/V copy, cut and paste. Ctrl+D duplicates with +2 mm offset. Pastes are atomic, deterministic and replayable in the project log.' }
    ]
  },
  {
    id: 'import-export',
    label: 'Import & export',
    intro: 'What every file is for, and what it does not prove.',
    entries: [
      { id: 'io-json', title: 'Export project JSON — the master', body: 'This is the only lossless, replayable project file. It contains the action log and parameters, not merely the current picture. Keep it with the jewellery project folder.' },
      { id: 'io-svg', title: 'Export SVG 1:1', body: 'Vector output for jigs and printable templates. Print at 100% / “actual size”, disable fit-to-page, and verify the built-in scale bar before cutting material.' },
      { id: 'io-jig-sheet', title: 'Export jig sheet — 1:1', body: 'The bench sheet of the peg board: the outline of the board, every hole at its drill coordinate, a numbered peg map, the peg schedule and the operation summary. It prints at 1:1 — measure the 100 mm verification bar and check it against the print tolerance of the project before you drill.' },
      { id: 'io-cut-list', title: 'Export cut list', body: 'A printable page with the wire every named section needs: the centreline length, the trim allowance, the length to cut, the parts the section carries and the stock to buy. The numbers come from the same cut list the app shows, so the sheet and the screen cannot disagree.' },
      { id: 'io-checklist', title: 'Export checklist', body: 'The order of the work at the bench: the derived operation sequence of every jig with the bench steps merged in, plus the tools you need on the table. The order is derived from the design, not written by hand.' },
      { id: 'io-csv', title: 'Export peg CSV', body: 'Peg/jig schedule with positions, diameters and assembly order, for machines and for interchange. The bench uses the printable jig sheet, the cut list and the checklist.' },
      { id: 'io-step', title: 'Export STEP AP242', body: 'Interchange for CAD review. Availability depends on the OpenCASCADE kernel loading successfully; failure is reported in the status/log, not silently ignored.' },
      { id: 'io-stl', title: 'Export STL', body: 'Mesh output for 3D printing checks and preview. It is not a validation of springback, work hardening or solder-free joint behaviour.' },
      { id: 'io-dxf', title: 'Export DXF', body: '2D interchange for workshop drawing programs. Like SVG, verify units and scale on import into the receiving application.' },
      { id: 'io-svg-import', title: 'SVG import', body: 'One SVG becomes one sketch. Units are mm, 1 unit = 1 mm, and y is flipped to the document coordinate system. viewBox is not rescaled. Circular arcs remain arcs; elliptical arcs become cubics. Unsupported text/images/CSS are ignored.' },
      { id: 'io-provenance', title: 'Name before sharing', body: 'Set a real project name and add relevant notes/parameters. Every export manifest carries version, units, tolerances, schema, material and calibration references where available.' }
    ]
  },
  {
    id: 'manufacturing',
    label: 'Manufacturing',
    intro: 'The app is a production assistant, not a release authority.',
    entries: [
      { id: 'mfg-preview', title: 'Preview is the default', body: 'Sketches, strands, weaves and generated products remain Preview until evidence exists. Do not treat an exported file, successful offset or pretty render as proof of formability.' },
      { id: 'mfg-material', title: 'Material batch first', body: 'Record supplier, product, lot, alloy, temper, surface, nominal diameter and, when measured, actual diameter/ovality/mass. Predictions without a batch are clearly labelled low confidence.' },
      { id: 'mfg-calibration', title: 'Calibration and fixtures', body: 'Create a diameter-range calibration with surfaces/tempers and the fixture used. Measure springback and minimum bend radius before trusting derived bend values.' },
      { id: 'mfg-physical', title: 'Physical test gate', body: 'ManufacturingValidated requires an accepted physical result tied to the feature or its material batch. The app enforces this in the release control; bypassing it is not supported.' },
      { id: 'mfg-springback', title: 'Springback', body: 'Enter measured unload angle or radius from a test strip. The calculator can flag “over-bend” only within the calibrated material/diameter range; outside it, test first.' },
      { id: 'mfg-cutlength', title: 'Cut length', body: 'Cut-length predictions are geometry plus material behaviour. They help order stock; they do not replace a trial bend and remeasure loop.' },
      { id: 'mfg-jigs', title: 'Jigs', body: 'CSV jig manifests are drilling instructions, not an instruction to make metal. Check peg diameters, board thickness and clamping order against the actual wire before use.' }
    ]
  },
  {
    id: 'troubleshooting',
    label: 'Troubleshooting',
    intro: 'Common failure modes and the quickest safe response.',
    entries: [
      { id: 'fix-svg-empty', title: 'SVG import found nothing', body: 'Check that the file contains visible path/shape elements and is not only <defs>, <style> or text. Convert text to outlines in the drawing program before importing.' },
      { id: 'fix-svg-flipped', title: 'Imported SVG appears mirrored', body: 'SVG y is down; the importer flips it to y-up. If the drawing was authored in a y-down CAD convention, mirror after import rather than editing coordinates by hand.' },
      { id: 'fix-svg-scale', title: 'SVG import scale looks wrong', body: 'The importer does not apply viewBox scaling. Set the source SVG width/height in mm or scale the shapes to known dimensions before import.' },
      { id: 'fix-offset', title: 'Offset fails', body: 'Offset supports lines and arcs only, and the offset must be non-zero. Convert cubics to editable Bézier segments first or redraw the boundary with lines/arcs.' },
      { id: 'fix-fillet', title: 'Fillet fails', body: 'Fillet requires two line curves sharing (or nearly sharing) an endpoint and a radius shorter than both free ends. Fillet arc-to-line and impossible radii are intentionally rejected.' },
      { id: 'fix-split', title: 'Split at intersection does nothing', body: 'Cubic/cubic intersections are not guessed. Split one cubic at a line/arc crossing first, or divide it manually with Knife.' },
      { id: 'fix-print', title: 'Printed SVG is not 100%', body: 'Use actual size / 100%, disable “fit to page”, and verify the printed calibration/scale bar before trusting a jig or layout.' },
      { id: 'fix-document', title: 'Browser shows stale geometry', body: 'Autosave is local to this browser profile. Use Export project JSON as a backup. Reloading picks up the last autosaved log for this browser.' }
    ]
  },
  {
    id: 'shortcuts',
    label: 'Shortcuts',
    intro: 'Keyboard-first operation. Shortcuts are ignored while typing in inputs.',
    entries: []
  }
];

export const SHORTCUT_ROWS: Array<[string, string]> = [
  ['V', 'Select tool'],
  ['H', 'Pan tool'],
  ['P', 'Pen — click = corner, drag = curve'],
  ['K', 'Knife — split curve at click point'],
  ['R / E / N / S', 'Rect / Ellipse / Polygon / Star tool'],
  ['G', 'Toggle snapping'],
  ['Space / middle-drag', 'Pan'],
  ['Wheel', 'Zoom at cursor'],
  ['Ctrl+A', 'Select all visible curves'],
  ['Ctrl+C / Ctrl+X', 'Copy / cut selection'],
  ['Ctrl+V', 'Paste at +2 mm; repeats step further'],
  ['Ctrl+D', 'Duplicate at +2 mm'],
  ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo; Ctrl+Y also redoes'],
  ['Delete / Backspace', 'Delete selected curves'],
  ['Enter / Esc', 'Finish / cancel pen stroke'],
  ['Esc', 'Clear selection or close this panel'],
  ['?', 'Toggle this guide']
];

export function allHelpEntries(): GuideEntry[] {
  return HELP_SECTIONS.flatMap((section) => section.entries);
}

export function allGuideActions(): GuideAction[] {
  return allHelpEntries().flatMap((entry) => entry.actions ?? []);
}
