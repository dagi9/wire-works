export type LengthUnit = 'mm' | 'in';
export type AngleUnit = 'degree' | 'radian';

export const MM_PER_INCH = 25.4;

export function inchesToMm(value: number): number {
  return value * MM_PER_INCH;
}

export function mmToInches(value: number): number {
  return value / MM_PER_INCH;
}

export function radiansToDegrees(value: number): number {
  return (value * 180) / Math.PI;
}

export function degreesToRadians(value: number): number {
  return (value * Math.PI) / 180;
}

export function formatLengthMm(valueMm: number, digits = 3): string {
  return `${trimNumber(valueMm, digits)} mm`;
}

export function formatAngleDegrees(valueDeg: number, digits = 2): string {
  return `${trimNumber(valueDeg, digits)}°`;
}

export function parseLengthToMm(input: string): number {
  const normalized = input.trim().toLowerCase();
  const match = normalized.match(/^(-?\d+(?:\.\d+)?)\s*(mm|in|inch|inches|")?$/);
  if (!match) throw new Error(`Invalid length: ${input}`);
  const value = Number(match[1]);
  const unit = match[2];
  if (unit === 'in' || unit === 'inch' || unit === 'inches' || unit === '"') return inchesToMm(value);
  return value;
}

function trimNumber(value: number, digits: number): string {
  return Number(value.toFixed(digits)).toString();
}
