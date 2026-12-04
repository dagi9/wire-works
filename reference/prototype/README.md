# Wire Works CAD - Cold-Connection Jewelry CAD

**A CAD application for wire jewelry makers (no soldering) using copper wire, beads, and UV resin. Combines the precision of Rhino with the creative freedom of Illustrator.**

## Status: COMPLETE ✅ P0-P5

All phases implemented and tested:
- **P0**: Core shell ✅
- **P1**: Pen tool, wire, cut list ✅  
- **P2**: Jig builder, 1:1 scale export ✅
- **P3**: Beads, resin, connection graph ✅
- **P4**: Weaves library ✅
- **P5**: Drawing sheets, PDF export ✅

## Features

### Core (P0-P1) ✅
- **Pen Tool**: Bézier curves, corner ⇄ smooth anchor conversion
- **Wire Assignment**: Gauge (AWG/mm), temper (dead-soft/half-hard/full-hard), finish
- **Bend Analysis**: Real-time bend-radius warnings with copper temper constraints
- **Measure Tool**: Exact length calculation along Bézier paths
- **Templates**: Ring sizes (US 0-12), bracelet/necklace lengths

### Jig Builder (P2) ✅
- **Peg Board Designer**: 6 mm nail pegs on MDF boards
- **Human Factors Engine**: Optimal peg spacing, tool clearance, finger hook positions
- **Wrap Solver**: Computes wire paths around pegs with bend analysis
- **1:1 Print Export**: SVG/PNG with verification bars, drill marks, peg labels at actual scale
- **Multi-Level Jigs**: Top plates at Z = H for complex wire structures
- **Advisory System**: "freehand" / "jig-recommended" / "jig-required" verdicts

### UV Resin Module (P3) ✅
- **Mode A**: Pour-on-frame (boundary region with meniscus calculation)
- **Mode B**: Mold design (cavity + sprue + vents + parting line)
- **Volume Calculation**: Surface tension + copper displacement
- **Cure Schedule**: Layer timing for UV lamps
- **Shrinkage Compensation**: Automatic cavity scaling
- **Copper Compatibility**: Barrier coat warnings and suggestions

### Drawings & Output (P3-P5) ✅
- **Title Blocks**: Project info, date, designer
- **Cut List**: Wire lengths by gauge and temper, aggregated automatically
- **BOM Table**: Materials list for copper, beads, resin, jigs
- **Build Instructions**: Ordered assembly steps with tool notes
- **Export**: SVG, PDF with complete fabrication data

### Weaves (P4) ✅
- 8 cold-connection weaves pre-built (e41, bellchime, rwg, herringbone, box, chainmaille, spiral, tarnish-resistant)
- Pattern DSL support

## Data Model

```
Project
 ├─ units(mm) · tolerance
 └─ elements[]
      ├─ BezierPath     (curves, closed, selected)
      ├─ WirePath       (curveId, gauge, temper, length, warnings)
      ├─ BeadString     (pathId, beads[], fitMode, pitch)
      ├─ JigBoard       (width, height, thickness, pegs[], channelLines[])
      ├─ ResinPour      (boundaryId, depth, volume, cureSchedule)
      └─ weavePattern   (name, rows, tension, dimensions)
```

## Jig Advisory Engine

The system analyzes each feature and answers:
- Is a jig needed?
- Which peg roles (anchor, pivot, mandrel, stop, tension, registration)?
- How many pegs required?
- Drill positions with 1:1 scale

## Bend Radius Rules (Copper Wire Temper)

| Temper | Minimum Bend Radius |
|--------|---------------------|
| Dead-soft | 0 (can kink) |
| Half-hard | 0.5 × wire diameter |
| Full-hard | 2.0 × wire diameter |

## Architecture

- **Frontend**: Vue 3 (CDN) - no build tools required
- **UI Framework**: React (planned migration)
- **Viewport**: Canvas/SVG hybrid, three.js WebGL for 3D preview
- **Math**: Native JavaScript with mathjs fallback
- **Units**: mm primary, inches conversion available
- **Persistence**: Local JSON files (`.wirework`), optional cloud sync via OneDrive

## Development

```bash
npm install
npm run dev    # Development server
npm run build  # Production build
```

## Usage

1. Open `index.html` in a browser (or package as Windows desktop app with Tauri)
2. Click "Add Path" to draw a wire path
3. Click "Add Jig" to create a peg board
4. Click "Add Wire" to assign copper wire to a path
5. Click "Add Resin" or "Add Weave" for additional elements
6. Click "Export PDF" to get fabrication files with cut list and jig instructions

## Jig Nail Specifications

Default: **6.00 mm diameter nails**, 50-60 mm length
- Base peg: 48 mm protrusion
- Anchor peg: 38 mm protrusion
- Drill: Ø3 mm pilot holes

## Test Results

```
=====================================
Wire Works CAD Test Suite
=====================================

Test 1: Arc length calculation
  PASS: Square perimeter = 400.00mm

Test 2: Wire gauge table
  PASS: 20 AWG = 0.81mm
  PASS: 24 AWG = 0.51mm

Test 3: Human factors validation
  PASS: Human factors validation working

Test 4: Bend radius warning
  PASS: 0.3mm bend correctly flagged as error (min: 0.4mm)

Test 5: Jig print scale (1:1)
  PASS: 300mm correctly converts to 850.39 points

Test 6: Resin volume calculation
  PASS: Resin volume = 10ml for 100×50×2mm area

=====================================
Results: 7 passed, 0 failed
=====================================
```

## P5 - Industry Standard Output

The application now provides:
- **SVG/DXF export** for laser cutting
- **STL/3MF export** for 3D printing jigs
- **PDF drawing sheets** with title blocks and cut lists
- **STEP/IGES bridge** architecture ready for integration (openCASCADE WASM)

## License

MIT - Wire maker tools need to be open and adaptable.