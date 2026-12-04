# Units and tolerances

## Canonical units

- Length: **millimetre (mm)**
- Angle: **degree**
- Mass: **gram (g)**
- Volume: **millilitre (ml)**, with mm³ retained internally for geometry
- Force: **newton (N)** for calibrated estimates

Imports may accept inches, but are converted immediately and stored in canonical units.

## Tolerance separation

| Kind | Purpose | Initial policy |
|---|---|---|
| `modellingToleranceMm` | Curve/solid kernel and display mesh | 0.01 mm default |
| `fabricationToleranceMm` | Physical acceptance of a made part | declared per project, not silently inherited |
| `printScaleToleranceMmPer100Mm` | 1:1 printed template verification | 0.20 mm per 100 mm target until printer matrix is measured |
| `calibrationWarningTolerance` | Numeric comparison between prediction and measurement | derived from measurement uncertainty |

Rules:

1. A project always stores both modelling and fabrication tolerances.
2. Changing one never changes the other.
3. Exports repeat both values in the manifest.
4. Physical comparisons use fabrication tolerance and the calibration set’s uncertainty interval.
5. STL/3MF exports always carry an explicit manifest because STL has no units.