/** Wire Works CAD - Units & Conversion System */
import { WIRE_GAUGES } from './models';
import { arcLength } from './geometry';

export class Units {
  static MM = 'mm' as const;
  static INCHES = 'inches' as const;
  
  static mmToInches(mm: number): number {
    return mm / 25.4;
  }
  
  static inchesToMm(inches: number): number {
    return inches * 25.4;
  }
  
  static format(value: number, unit: 'mm' | 'inches', precision = 2): string {
    if (unit === 'mm') {
      return `${value.toFixed(precision)} mm`;
    }
    return `${value.toFixed(precision)}"`;
  }
  
  static parse(input: string, defaultUnit: 'mm' | 'inches' = 'mm'): number {
    const match = input.match(/^-?\d+\.?\d*\s*(mm|")?/i);
    if (!match) return 0;
    
    const value = parseFloat(match[0]);
    const unit = match[1]?.toLowerCase();
    
    if (unit === '"' || unit === 'in') {
      return this.inchesToMm(value);
    }
    return value;
  }
}

export interface GaugeInfo {
  name: string;
  mm: number;
  inches: number;
}

export const GAUGE_TABLE: GaugeInfo[] = Object.entries(WIRE_GAUGES).map(([gauge, mm]) => ({
  name: gauge,
  mm: mm / 1000, // Convert to meters for internal use (but we'll work in mm)
  inches: mm / 25.4 / 1000
})).sort((a, b) => a.mm - b.mm);

export function getWireDiameterMm(gauge: string | number): number {
  if (typeof gauge === 'number') {
    // Assume it's a metric gauge in mm directly
    return gauge;
  }
  const entry = WIRE_GAUGES as any;
  return entry[gauge] || 0.635; // Default to 20 AWG
}

export function calculateWireLengthMm(pathPoints: any[], gauge: string | number): number {
  return arcLength(pathPoints) * 1; // Return in the same units as the curve (mm)
}

export function calculateWireWeight(massPerMeterG: number, lengthMm: number): number {
  return massPerMeterG * (lengthMm / 1000);
}

// Copper density
export const COPPER_DENSITY = 8.96; // g/cm³

export function weightFromDiameter(diameterMm: number, lengthMm: number): number {
  const radiusCm = diameterMm / 2 / 10;
  const lengthCm = lengthMm / 10;
  const volume = Math.PI * radiusCm * radiusCm * lengthCm;
  return volume * COPPER_DENSITY; // grams
}