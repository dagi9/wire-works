# Project schema v0.1

A native project is a JSON package with this root shape:

```json
{
  "schema": "wireworks.project/0.1",
  "id": "uuid",
  "name": "string",
  "createdAt": "iso-8601",
  "modifiedAt": "iso-8601",
  "units": { "length": "mm", "angle": "degree" },
  "tolerances": {
    "modellingMm": 0.01,
    "fabricationMm": 0.25,
    "printScaleMmPer100Mm": 0.2
  },
  "parameters": {},
  "relations": {},
  "objectIds": [],
  "featureIds": [],
  "exportIds": [],
  "materials": {},
  "calibrations": {},
  "objects": {},
  "features": {},
  "jigs": {},
  "exports": {}
}
```

Rules:

1. `schema` changes require a migration function and backward-loading test.
2. All lengths are stored in millimetres unless a field explicitly says otherwise.
3. All ids are stable strings; geometry must reference ids, not array positions. `objectIds` / `featureIds` / `exportIds` are ordering indexes only; the records keyed by id are authoritative.
4. Derived meshes are not stored as authoritative geometry.
5. Commands, not final state, define regeneration.
6. `exports` records the manifest for every generated file.
7. `relations` was added in E23 and `objects` gained the `group` variant in E24; both are **additive** — a document written before them still loads and is normalised (an empty `relations` record, no group objects). The schema string stays `wireworks.project/0.1`.