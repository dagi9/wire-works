# Confidence labels

Every user-visible calculation carries one of these labels.

| Label | Meaning | Allowed use |
|---|---|---|
| `Exact` | Analytic geometry result, no material prediction | May appear without material data |
| `Measured` | Directly measured in the referenced calibration set | Can support validated output |
| `Interpolated` | Inside calibrated domain | Estimate with uncertainty |
| `Extrapolated` | Outside calibrated domain | Warning + physical test required |
| `Heuristic` | Craft rule not yet measured | Preview guidance only |
| `Unavailable` | Required material data missing | Design allowed; fabrication prediction withheld or marked test-required |

## Release labels

| Label | Meaning |
|---|---|
| `Preview` | Software tests pass; not physically validated |
| `ManufacturingValidated` | Software tests pass and fabricated reference evidence agrees within declared tolerances |

ManufacturingValidated status is stored per feature/material batch/project, never globally inferred from the application version.