export interface Tolerances {
  /** Geometry kernel/display tolerance in millimetres. */
  modellingMm: number;
  /** Acceptance tolerance for a physically fabricated part, in millimetres. */
  fabricationMm: number;
  /** Printed 1:1 template error target per 100 mm. */
  printScaleMmPer100Mm: number;
}

export const DEFAULT_TOLERANCES: Tolerances = {
  modellingMm: 0.01,
  fabricationMm: 0.25,
  printScaleMmPer100Mm: 0.2
};

export function validateTolerances(tolerances: Tolerances): void {
  for (const [key, value] of Object.entries(tolerances)) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(`Tolerance ${key} must be a positive finite number, got ${value}`);
    }
  }
}

export function isWithinFabricationTolerance(errorMm: number, tolerances: Tolerances): boolean {
  return Math.abs(errorMm) <= tolerances.fabricationMm;
}
