# Object taxonomy

## Geometry

| Object | Meaning |
|---|---|
| `Point2/Point3` | Immutable coordinates in the active model space |
| `Curve` | Line, arc, B-spline/NURBS or composite centreline |
| `Surface` | NURBS or analytic surface used as a support |
| `Solid` | B-rep solid, normally a swept wire profile |
| `Mesh` | Derived tessellation; never authoritative |

## Wire jewellery

| Object | Meaning |
|---|---|
| `Strand` | A continuous wire path with material assignment |
| `WireProfile` | Diameter, ovality or custom cross-section |
| `JumpRing` | Closed cold-formed ring with opening information |
| `Coil` | Helical wrap with mandrel, pitch and turn count |
| `Wrap` | Wire around another strand, bead, stone or peg |
| `Crossing` | Ordered over/under event in a weave |
| `Bead` | Measured external geometry and hole diameter |
| `Stone` | Cut stone with millimetre dimensions and a girdle outline |
| `Finding` | Purchased finding: ear hook, jump ring, clasp, bail |
| `Setting` | Bezel, cage or prong assembly |
| `Closure` | Cold mechanical closure: jump ring, wrapped loop, clasp interface |
| `ResinRegion` | Closed boundary for pour-on-frame or mould design |

## Tooling

| Object | Meaning |
|---|---|
| `JigBoard` | Physical board with dimensions and datum |
| `Peg` | Nail/mandrel with role, position, height and cut length |
| `Guide` | Through-hole or channel constraining wire |
| `JigOperation` | One ordered forming/wrapping/removal step |
| `BenchStep` | One ordered hand-work step that does not belong on the board |

## Document

| Object | Meaning |
|---|---|
| `Project` | Root document package |
| `Feature` | Parametric node in the feature graph |
| `Parameter` | Named expression input |
| `Relation` | Design intent between two entities; the driver holds the truth |
| `Group` | Named set of wire paths and parts — a named wire section of the piece |
| `MaterialBatch` | Measured supplier batch used by predictions |
| `CalibrationSet` | Versioned measured data for one material family |
| `ExportManifest` | Units, tolerances, revisions and software/calibration versions |
