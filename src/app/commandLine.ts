import type { Command } from '../document/commands';
import type { ObjectId } from '../domain/ids';
import { degreesToRadians } from '../domain/units';
import { FINDING_TYPES, findingDefaultSizeMm, type FindingType } from '../domain/components';
import { LIBRARY_COMPONENT_KINDS, LIBRARY_ENTRY_KINDS, type LibraryEntryKind } from '../domain/library';
import { RECIPES, recipeById } from '../domain/recipes';
import { findPattern, patternIds, type PatternId } from '../features/weave/engine/patterns/library';
import { parseDraft } from '../features/weave/engine/draft/parse';
import type { WeaveDraft } from '../features/weave/engine/draft/types';
import type { ShapeOutline } from '../features/weave/engine/geometry/outline';
import { circleOutline, outlineFromShape } from './shapeOutline';
import { fitSpline } from './stroke/fitSpline';
import { CURVE_SPLIT_POSITION_ERROR, DEFAULT_CURVE_SPLIT_T, isValidCurveSplitPosition } from '../geometry/curveEdit';

export type ParseResult =
  | { ok: true; command: Omit<Command, 'projectId' | 'at'> }
  | { ok: false; error: string };

const ACTIVE = '@active';

export function parseCommandLine(input: string, now = new Date().toISOString()): ParseResult & { at: string } {
  const at = now;
  const text = input.trim();
  if (!text) return { ok: false, error: 'Empty command', at };

  const nameMatch = text.match(/^name\s+(.+)$/i);
  if (nameMatch) {
    return { ok: true, at, command: { type: 'project.setName', name: nameMatch[1].trim() } as any };
  }

  const tolMatch = text.match(/^tol\s+(modelling|fabrication|print)\s+(\d+(?:\.\d+)?)$/i);
  if (tolMatch) {
    const key = tolMatch[1].toLowerCase();
    const value = Number(tolMatch[2]);
    const keys = {
      modelling: 'modellingMm',
      fabrication: 'fabricationMm',
      print: 'printScaleMmPer100Mm'
    } as const;
    return {
      ok: true,
      at,
      command: { type: 'project.setTolerance', key: keys[key as keyof typeof keys], value } as any
    };
  }

  const curveSplitMatch = text.match(/^curve\s+split\s+(\S+)(?:\s+(\S+))?$/i);
  if (curveSplitMatch) {
    const t = curveSplitMatch[2] === undefined ? DEFAULT_CURVE_SPLIT_T : Number(curveSplitMatch[2]);
    if (!isValidCurveSplitPosition(t)) return { ok: false, error: CURVE_SPLIT_POSITION_ERROR, at };
    return { ok: true, at, command: { type: 'curve.split', sketchId: ACTIVE, curveId: curveSplitMatch[1], t } as any };
  }

  const curveOffsetMatch = text.match(/^curve\s+offset\s+(\S+)\s+(-?\d+(?:\.\d+)?)$/i);
  if (curveOffsetMatch) {
    const distanceMm = Number(curveOffsetMatch[2]);
    if (!Number.isFinite(distanceMm) || distanceMm === 0) return { ok: false, error: 'offset distance must be non-zero', at };
    return { ok: true, at, command: { type: 'curve.offset', sketchId: ACTIVE, curveId: curveOffsetMatch[1], distanceMm } as any };
  }

  const curveFilletMatch = text.match(/^curve\s+fillet\s+(\S+)\s+(\S+)\s+(\d+(?:\.\d+)?)$/i);
  if (curveFilletMatch) {
    const radiusMm = Number(curveFilletMatch[3]);
    if (!Number.isFinite(radiusMm) || radiusMm <= 0) return { ok: false, error: 'fillet radius must be positive', at };
    return { ok: true, at, command: { type: 'curve.fillet', sketchId: ACTIVE, curveIds: [curveFilletMatch[1], curveFilletMatch[2]], radiusMm } as any };
  }

  const curveSplitAtMatch = text.match(/^curve\s+splitat\s+(\S+)\s+(\S+)$/i);
  if (curveSplitAtMatch) {
    return { ok: true, at, command: { type: 'curve.splitAtIntersections', sketchId: ACTIVE, curveIds: [curveSplitAtMatch[1], curveSplitAtMatch[2]] } as any };
  }

  const curveDeleteMatch = text.match(/^curve\s+delete\s+(\S+)$/i);
  if (curveDeleteMatch) {
    return { ok: true, at, command: { type: 'curve.remove', sketchId: ACTIVE, curveId: curveDeleteMatch[1] } as any };
  }

  const curveWireMatch = text.match(/^curve\s+wire\s+(\S+)\s+(off|\d+(?:\.\d+)?)$/i);
  if (curveWireMatch) {
    const raw = curveWireMatch[2].toLowerCase();
    const diameterMm = raw === 'off' ? undefined : Number(raw);
    if (diameterMm !== undefined && (!Number.isFinite(diameterMm) || diameterMm <= 0 || diameterMm > 10)) {
      return { ok: false, error: 'wire diameter must be within (0, 10] mm', at };
    }
    return { ok: true, at, command: { type: 'curve.setWireDiameter', sketchId: ACTIVE, curveId: curveWireMatch[1], diameterMm } as any };
  }

  const shapeMatch = text.match(/^shape\s+(rect|ellipse|polygon|star)\s+(.+)$/i);
  if (shapeMatch) {
    const kind = shapeMatch[1].toLowerCase() as 'rect' | 'ellipse' | 'polygon' | 'star';
    const nums = shapeMatch[2].trim().split(/\s+/).map(Number);
    if (nums.some((v) => !Number.isFinite(v))) return { ok: false, error: 'shape expects finite numbers', at };
    const need: Record<string, number> = { rect: 4, ellipse: 4, polygon: 3, star: 4 };
    const max: Record<string, number> = { rect: 4, ellipse: 4, polygon: 4, star: 5 };
    if (nums.length < need[kind] || nums.length > max[kind]) {
      return { ok: false, error: `shape ${kind} expects ${need[kind]}${max[kind] > need[kind] ? `–${max[kind]}` : ''} numbers (cx cy …)`, at };
    }
    const [cx, cy, a, b, c] = nums;
    let params: Record<string, number>;
    if (kind === 'rect') params = { cx, cy, w: a, h: b };
    else if (kind === 'ellipse') params = { cx, cy, rx: a, ry: b };
    else if (kind === 'polygon') params = { cx, cy, r: a, sides: c ?? 6 };
    else params = { cx, cy, r: a, rInner: b, points: c ?? 5 };
    return { ok: true, at, command: { type: 'shape.add', sketchId: ACTIVE, shape: kind, params } as any };
  }

  const componentResult = parseComponentCommand(text);
  if (componentResult) {
    return componentResult.ok
      ? { ok: true, command: componentResult.command, at }
      : { ok: false, error: componentResult.error, at };
  }

  const paramMatch = text.match(/^param\s+([A-Za-z_]\w*)\s*=\s*(.+)$/);  if (paramMatch) {
    return {
      ok: true,
      at,
      command: { type: 'parameter.add', name: paramMatch[1], expression: paramMatch[2].trim() } as any
    };
  }

  const paramSetMatch = text.match(/^param\s+set\s+([A-Za-z_]\w*)\s*=\s*(.+)$/i);
  if (paramSetMatch) {
    return {
      ok: true,
      at,
      command: { type: 'parameter.set', name: paramSetMatch[1], expression: paramSetMatch[2].trim() } as any
    };
  }

  const paramRemoveMatch = text.match(/^param\s+remove\s+([A-Za-z_]\w*)$/i);
  if (paramRemoveMatch) {
    return { ok: true, at, command: { type: 'parameter.remove', name: paramRemoveMatch[1] } as any };
  }

  const relationResult = parseRelationCommand(text);
  if (relationResult) {
    return relationResult.ok
      ? { ok: true, command: relationResult.command, at }
      : { ok: false, error: relationResult.error, at };
  }

  const groupResult = parseGroupCommand(text);
  if (groupResult) {
    return groupResult.ok
      ? { ok: true, command: groupResult.command, at }
      : { ok: false, error: groupResult.error, at };
  }

  const libraryResult = parseLibraryCommand(text);
  if (libraryResult) {
    return libraryResult.ok
      ? { ok: true, command: libraryResult.command, at }
      : { ok: false, error: libraryResult.error, at };
  }

  const sketchFirstResult = parseSketchFirstCommand(text);
  if (sketchFirstResult) {
    return sketchFirstResult.ok
      ? { ok: true, command: sketchFirstResult.command, at }
      : { ok: false, error: sketchFirstResult.error, at };
  }

  const materialMatch = text.match(/^material\s+(.+)$/i);
  if (materialMatch) {
    const kv = parseKeyValues(materialMatch[1]);
    if (!kv.ok) return { ok: false, error: kv.error, at };
    const required = ['supplier', 'product', 'lot', 'alloy', 'temper', 'surface', 'nominal'] as const;
    for (const key of required) {
      if (!kv.values[key]) return { ok: false, error: `material requires ${key}=...`, at };
    }
    const temper = kv.values.temper as string;
    const surface = kv.values.surface as string;
    if (!['dead-soft', 'half-hard', 'full-hard', 'unknown'].includes(temper)) {
      return { ok: false, error: `Unsupported temper: ${temper}`, at };
    }
    if (!['bare', 'coated'].includes(surface)) return { ok: false, error: `Unsupported surface: ${surface}`, at };
    const nominal = Number(kv.values.nominal);
    if (kv.values.stock !== undefined && !(Number(kv.values.stock) > 0)) {
      return { ok: false, error: 'material stock must be a positive length in millimetres', at };
    }
    const batch = {
      supplier: kv.values.supplier!,
      productName: kv.values.product!,
      lot: kv.values.lot!,
      alloy: kv.values.alloy!,
      temper,
      surface,
      nominalDiameterMm: nominal,
      measuredDiameterMm: kv.values.measured !== undefined ? Number(kv.values.measured) : undefined,
      ovalityMm: kv.values.ovality !== undefined ? Number(kv.values.ovality) : undefined,
      measuredMassPerMeterG: kv.values.mass !== undefined ? Number(kv.values.mass) : undefined,
      stockLengthMm: kv.values.stock !== undefined ? Number(kv.values.stock) : undefined,
      coating: kv.values.coating,
      purchasedAt: kv.values.purchasedAt,
      notes: kv.values.notes
    } as any;
    return { ok: true, at, command: { type: 'material.batch.add', batch } as any };
  }

  const calibrationMatch = text.match(/^calibration\s+(\S+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+([A-Za-z,-]+)(?:\s+([A-Za-z,-]+))?$/i);
  if (calibrationMatch) {
    const surfaces = calibrationMatch[4].split(',').map((s) => s.trim().toLowerCase());
    if (surfaces.some((s) => !['bare', 'coated'].includes(s))) {
      return { ok: false, error: `calibration surfaces must be bare/coated: ${calibrationMatch[4]}`, at };
    }
    const tempers = calibrationMatch[5]?.split(',').map((s) => s.trim().toLowerCase());
    if (tempers?.some((s) => !['dead-soft', 'half-hard', 'full-hard', 'unknown'].includes(s))) {
      return { ok: false, error: `calibration tempers must be dead-soft/half-hard/full-hard/unknown: ${calibrationMatch[5]}`, at };
    }
    return {
      ok: true,
      at,
      command: {
        type: 'calibration.add',
        calibration: {
          version: 1,
          materialFamily: calibrationMatch[1],
          diameterRangeMm: { min: Number(calibrationMatch[2]), max: Number(calibrationMatch[3]) },
          surfaces: surfaces as any,
          tempers: tempers as any,
          createdAt: at,
          measurements: []
        }
      } as any
    };
  }

  const strandMatch = text.match(/^strand(?:\s+(.+))?$/i);
  if (strandMatch) {
    const rest = (strandMatch[1] ?? '').trim();
    const tokens = rest ? rest.split(/\s+/) : [];
    let sketchId = ACTIVE;
    let name: string | undefined;
    if (tokens[0]?.startsWith('sk_')) {
      sketchId = tokens[0];
      name = tokens.slice(1).join(' ') || undefined;
    } else if (rest) {
      name = rest;
    }
    return { ok: true, at, command: { type: 'strand.add', sketchId, name } as any };
  }

  const mirrorMatch = text.match(/^mirror(?:\s+(.+))?$/i);
  if (mirrorMatch) {
    const rest = (mirrorMatch[1] ?? '').trim();
    const tokens = rest ? rest.split(/\s+/) : [];
    let sourceSketchId = ACTIVE;
    let name: string | undefined;
    if (tokens[0]?.startsWith('sk_')) {
      sourceSketchId = tokens[0];
      name = tokens.slice(1).join(' ') || undefined;
    } else if (rest) {
      name = rest;
    }
    return { ok: true, at, command: { type: 'sketch.mirrorX', sourceSketchId, name } as any };
  }

  const productMatch = text.match(/^(ring|pendant|cuff|weave)\s+(.+)$/i);
  if (productMatch) {
    const kind = productMatch[1].toLowerCase();
    if (kind === 'weave') {
      const rest = productMatch[2].trim();
      const first = rest.split(/\s+/)[0]?.toLowerCase() ?? '';
      if (WEAVE_SUBCOMMANDS.has(first)) {
        const result = parseWeaveCommand(rest);
        if (!result) return { ok: false, error: `Unknown weave command: ${first}`, at };
        return result.ok ? { ok: true, command: result.command, at } : { ok: false, error: result.error, at };
      }
      const result = parseWeaveGenerate(rest);
      if (!result.ok) return { ok: false, error: result.error, at };
      return { ok: true, at, command: result.command as any };
    }
    const kv = parseKeyValues(productMatch[2]);
    if (!kv.ok) return { ok: false, error: kv.error, at };
    const params: Record<string, number> = {};
    for (const [key, value] of Object.entries(kv.values)) {
      if (key === 'name' || key === 'material' || key === 'jig') continue;
      const n = Number(value);
      if (!Number.isFinite(n)) return { ok: false, error: `${kind} parameter ${key} must be numeric`, at };
      params[key] = n;
    }
    const jigValue = (kv.values.jig ?? 'false').toLowerCase();
    if (!['true', 'false'].includes(jigValue)) return { ok: false, error: 'jig must be true or false', at };
    return {
      ok: true,
      at,
      command: {
        type: 'product.generate',
        kind,
        name: kv.values.name,
        params,
        materialBatchId: kv.values.material,
        jig: jigValue === 'true'
      } as any
    };
  }

  const fixtureMatch = text.match(/^fixture\s+(\S+)\s+(\S+)(?:\s+(.+))?$/i);
  if (fixtureMatch) {
    const type = fixtureMatch[2].toLowerCase();
    const allowed = ['mandrel', 'angle-bend', 'coil', 'pull-through', 'surface', 'other'];
    if (!allowed.includes(type)) return { ok: false, error: `Unknown fixture type: ${type}`, at };
    let mandrelDiametersMm: number[] | undefined;
    const kv: any = fixtureMatch[3] ? parseKeyValues(fixtureMatch[3]) : { ok: true, values: {} };
    if (!kv.ok) return { ok: false, error: kv.error, at };
    if (kv.values.mandrels) mandrelDiametersMm = kv.values.mandrels.split(',').map(Number);
    return {
      ok: true,
      at,
      command: { type: 'fixture.add', fixture: { name: fixtureMatch[1], type: type as any, mandrelDiametersMm, notes: kv.values.notes } } as any
    };
  }

  const measureReject = text.match(/^measure\s+reject\s+(msr_\S+)\s+(.+)$/i);
  if (measureReject) {
    return { ok: true, at, command: { type: 'calibration.measurement.setValidity', measurementId: measureReject[1], valid: false, rejectionReason: measureReject[2] } as any };
  }

  const measureMatch = text.match(/^measure\s+(.+)$/i);
  if (measureMatch) {
    const kv = parseKeyValues(measureMatch[1]);
    if (!kv.ok) return { ok: false, error: kv.error, at };
    const required = ['batch', 'fixture', 'type', 'date', 'operator', 'specimen', 'method'] as const;
    for (const key of required) if (!kv.values[key]) return { ok: false, error: `measure requires ${key}=...`, at };
    const raw: Record<string, number | string> = {};
    const derived: Record<string, number> = {};
    for (const [key, value] of Object.entries(kv.values)) {
      if (key.startsWith('raw_')) raw[key.slice(4)] = Number.isFinite(Number(value)) ? Number(value) : value;
      if (key.startsWith('derived_')) derived[key.slice(8)] = Number(value);
    }
    return {
      ok: true,
      at,
      command: {
        type: 'calibration.measurement.add',
        measurement: {
          calibrationSetId: kv.values.calibration,
          materialBatchId: kv.values.batch,
          fixtureId: kv.values.fixture,
          testType: kv.values.type as any,
          date: kv.values.date,
          operator: kv.values.operator,
          specimenId: kv.values.specimen,
          method: kv.values.method,
          raw,
          derived,
          valid: (kv.values.valid ?? 'true').toLowerCase() !== 'false',
          createdAt: at
        }
      } as any
    };
  }


  const specimenMatch = text.match(/^specimen\s+(.+)$/i);
  if (specimenMatch) {
    const kv = parseKeyValues(specimenMatch[1]);
    if (!kv.ok) return { ok: false, error: kv.error, at };
    if (!kv.values.batch) return { ok: false, error: 'specimen requires batch=...', at };
    return {
      ok: true,
      at,
      command: {
        type: 'physicalTest.specimen.add',
        specimen: {
          description: kv.values.desc ?? 'physical test specimen',
          strandId: kv.values.strand,
          featureId: kv.values.feature,
          materialBatchId: kv.values.batch,
          calibrationSetId: kv.values.calibration,
          quantity: kv.values.quantity,
          expected: kv.values.expected !== undefined ? { value: Number(kv.values.expected), unit: kv.values.unit ?? 'mm', confidence: (kv.values.confidence as any) ?? 'Heuristic' } : undefined,
          createdAt: at
        }
      } as any
    };
  }

  const testResultMatch = text.match(/^test\s+result\s+(spc_\S+)\s+(.+)$/i);
  if (testResultMatch) {
    const kv = parseKeyValues(testResultMatch[2]);
    if (!kv.ok) return { ok: false, error: kv.error, at };
    if (kv.values.value === undefined) return { ok: false, error: 'test result requires value=...', at };
    return {
      ok: true,
      at,
      command: {
        type: 'physicalTest.result.record',
        specimenId: testResultMatch[1],
        measuredValue: Number(kv.values.value),
        unit: kv.values.unit ?? 'mm',
        // Without an explicit decision the bench decides: inside tolerance is accepted.
        accepted: kv.values.accepted === undefined ? undefined : kv.values.accepted.toLowerCase() === 'true',
        reason: kv.values.reason
      } as any
    };
  }

  const releaseMatch = text.match(/^release\s+(feat_\S+)\s+(Preview|ManufacturingValidated)$/i);
  if (releaseMatch) {
    return { ok: true, at, command: { type: 'feature.setReleaseLabel', featureId: releaseMatch[1], label: releaseMatch[2] as any } as any };
  }

  // E25: `jig v2` — the smart jig: peg roles, bench work, the derived
  // operation sequence and the cut list by named section. The check comes
  // before the plain `jig` verb, which would read "v2" as a name.
  const jigV2Match = text.match(/^jig\s+v2(?:\s+(.*))?$/i);
  if (jigV2Match) {
    const rest = (jigV2Match[1] ?? '').trim();
    const tokens = rest ? rest.split(/\s+/) : [];
    let sketchId = ACTIVE;
    let name: string | undefined;
    const options: Record<string, string> = {};
    for (const token of tokens) {
      const keyValue = token.match(/^([a-zA-Z]+)=(.+)$/);
      if (keyValue) {
        options[keyValue[1].toLowerCase()] = keyValue[2];
        continue;
      }
      if (token.startsWith('sk_')) sketchId = token;
      else name = name ? `${name} ${token}` : token;
    }
    const wireDiameterMm = options.wire ? Number(options.wire) : undefined;
    const minBendRadiusMm = options.radius ? Number(options.radius) : undefined;
    if (options.wire !== undefined && (!Number.isFinite(wireDiameterMm!) || wireDiameterMm! <= 0)) {
      return { ok: false, error: 'jig v2 wire= needs a positive diameter in mm', at };
    }
    if (options.radius !== undefined && (!Number.isFinite(minBendRadiusMm!) || minBendRadiusMm! <= 0)) {
      return { ok: false, error: 'jig v2 radius= needs a positive radius in mm', at };
    }
    const material = options.material?.toLowerCase();
    if (material !== undefined && !['mdf', 'steel', 'printed'].includes(material)) {
      return { ok: false, error: 'jig v2 material= must be MDF, steel or printed', at };
    }
    return {
      ok: true,
      at,
      command: {
        type: 'jig.generate',
        sketchId,
        name,
        mode: 'v2',
        wireDiameterMm,
        minBendRadiusMm,
        boardMaterial: material ? (material as 'MDF' | 'steel' | 'printed') : undefined
      } as any
    };
  }

  const jigMatch = text.match(/^jig(?:\s+(.+))?$/i);
  if (jigMatch) {
    const rest = (jigMatch[1] ?? '').trim();
    const tokens = rest ? rest.split(/\s+/) : [];
    let sketchId = ACTIVE;
    let name: string | undefined;
    if (tokens[0]?.startsWith('sk_')) {
      sketchId = tokens[0];
      name = tokens.slice(1).join(' ') || undefined;
    } else if (rest) {
      name = rest;
    }
    return { ok: true, at, command: { type: 'jig.generate', sketchId, name } as any };
  }

  const sketchMatch = text.match(/^sketch\s+(.+)$/i);
  if (sketchMatch) {
    return { ok: true, at, command: { type: 'sketch.add', name: sketchMatch[1].trim() } as any };
  }

  const renameMatch = text.match(/^rename\s+(sk_\S+)\s+(.+)$/i);
  if (renameMatch) {
    return { ok: true, at, command: { type: 'sketch.rename', sketchId: renameMatch[1], name: renameMatch[2].trim() } as any };
  }

  const lineMatch = curveTokens(text, 'line', 4);
  if (lineMatch.ok) {
    const [x1, y1, x2, y2] = lineMatch.nums;
    return {
      ok: true,
      at,
      command: {
        type: 'curve.add',
        sketchId: lineMatch.sketchId,
        kind: 'line',
        segment: { type: 'line', start: { x: x1, y: y1 }, end: { x: x2, y: y2 } }
      } as any
    };
  }
  if (lineMatch.error) return { ok: false, error: lineMatch.error, at };

  const circleMatch = curveTokens(text, 'circle', 3);
  if (circleMatch.ok) {
    const [cx, cy, r] = circleMatch.nums;
    return {
      ok: true,
      at,
      command: {
        type: 'curve.add',
        sketchId: circleMatch.sketchId,
        kind: 'arc',
        closed: true,
        segment: { type: 'arc', center: { x: cx, y: cy }, radiusMm: r, startAngleRad: 0, sweepAngleRad: 2 * Math.PI }
      } as any
    };
  }
  if (circleMatch.error) return { ok: false, error: circleMatch.error, at };

  const arcMatch = curveTokens(text, 'arc', 5);
  if (arcMatch.ok) {
    const [cx, cy, r, startDeg, sweepDeg] = arcMatch.nums;
    return {
      ok: true,
      at,
      command: {
        type: 'curve.add',
        sketchId: arcMatch.sketchId,
        kind: 'arc',
        segment: {
          type: 'arc',
          center: { x: cx, y: cy },
          radiusMm: r,
          startAngleRad: degreesToRadians(startDeg),
          sweepAngleRad: degreesToRadians(sweepDeg)
        }
      } as any
    };
  }
  if (arcMatch.error) return { ok: false, error: arcMatch.error, at };

  const cubicMatch = curveTokens(text, 'cubic', 8);
  if (cubicMatch.ok) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = cubicMatch.nums;
    return {
      ok: true,
      at,
      command: {
        type: 'curve.add',
        sketchId: cubicMatch.sketchId,
        kind: 'cubic',
        segment: {
          type: 'cubic',
          p0: { x: x0, y: y0 },
          p1: { x: x1, y: y1 },
          p2: { x: x2, y: y2 },
          p3: { x: x3, y: y3 }
        }
      } as any
    };
  }
  if (cubicMatch.error) return { ok: false, error: cubicMatch.error, at };

  return { ok: false, error: `Unknown command: ${text}`, at };
}

/** Aliases accepted for the finding catalogue types. */
const FINDING_ALIASES: Record<string, FindingType> = {
  earhook: 'earring-hook',
  'earring-hook': 'earring-hook',
  hook: 'earring-hook',
  jumpring: 'jump-ring',
  'jump-ring': 'jump-ring',
  ring: 'jump-ring',
  headpin: 'head-pin',
  'head-pin': 'head-pin',
  eyepin: 'eye-pin',
  'eye-pin': 'eye-pin',
  clasp: 'clasp',
  bail: 'bail',
  connector: 'connector'
};

interface ComponentArgs {
  numbers: number[];
  name: string;
  options: Record<string, string>;
}

/** Split "8 6 3 MyStone x=10 y=-4" into numbers, a name and key=value options. */
function parseComponentArgs(text: string, maxNumbers: number): ComponentArgs {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const numbers: number[] = [];
  let index = 0;
  for (; index < tokens.length && numbers.length < maxNumbers; index++) {
    if (!/^-?\d+(?:\.\d+)?$/.test(tokens[index])) break;
    numbers.push(Number(tokens[index]));
  }
  const options: Record<string, string> = {};
  const nameWords: string[] = [];
  for (; index < tokens.length; index++) {
    const match = tokens[index].match(/^([A-Za-z_]\w*)=(.*)$/);
    if (match) options[match[1].toLowerCase()] = match[2];
    else nameWords.push(tokens[index]);
  }
  return { numbers, name: nameWords.join(' '), options };
}

function readPosition(options: Record<string, string>): { position?: { x: number; y: number }; error?: string } {
  const hasX = options.x !== undefined;
  const hasY = options.y !== undefined;
  if (!hasX && !hasY) return {};
  if (!hasX || !hasY) return { error: 'Component position needs both x= and y=' };
  const x = Number(options.x);
  const y = Number(options.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { error: 'Component position x= and y= must be numbers' };
  return { position: { x, y } };
}

/**
 * E21 component verbs: `stone add`, `bead add`, `resin add`, `finding add`,
 * `component remove`. Returns undefined when the text is not a component command.
 */
function parseComponentCommand(text: string): ParseResult | undefined {
  const stoneMatch = text.match(/^stone\s+add\s+(.+)$/i);
  if (stoneMatch) {
    const args = parseComponentArgs(stoneMatch[1], 3);
    if (args.numbers.length !== 3) {
      return { ok: false, error: 'stone add expects 3 numbers (width height depth in mm)' };
    }
    const position = readPosition(args.options);
    if (position.error) return { ok: false, error: position.error };
    const [widthMm, heightMm, depthMm] = args.numbers;
    return {
      ok: true,
      command: {
        type: 'component.add',
        spec: {
          kind: 'stone',
          name: args.name || 'Stone',
          widthMm,
          heightMm,
          depthMm,
          position: position.position
        }
      } as any
    };
  }

  const beadMatch = text.match(/^bead\s+add\s+(.+)$/i);
  if (beadMatch) {
    const args = parseComponentArgs(beadMatch[1], 2);
    if (args.numbers.length !== 2) {
      return { ok: false, error: 'bead add expects 2 numbers (outer diameter hole diameter in mm)' };
    }
    const position = readPosition(args.options);
    if (position.error) return { ok: false, error: position.error };
    const [outerDiameterMm, holeDiameterMm] = args.numbers;
    return {
      ok: true,
      command: {
        type: 'component.add',
        spec: {
          kind: 'bead',
          name: args.name || 'Bead',
          outerDiameterMm,
          holeDiameterMm,
          material: args.options.material,
          position: position.position
        }
      } as any
    };
  }

  const resinMatch = text.match(/^resin\s+add\s+(.+)$/i);
  if (resinMatch) {
    const args = parseComponentArgs(resinMatch[1], 3);
    if (args.numbers.length !== 3) {
      return { ok: false, error: 'resin add expects 3 numbers (width height depth in mm)' };
    }
    const position = readPosition(args.options);
    if (position.error) return { ok: false, error: position.error };
    const [widthMm, heightMm, depthMm] = args.numbers;
    return {
      ok: true,
      command: {
        type: 'component.add',
        spec: {
          kind: 'resin',
          name: args.name || 'Resin',
          widthMm,
          heightMm,
          depthMm,
          layerCount: args.options.layers ? Number(args.options.layers) : undefined,
          position: position.position
        }
      } as any
    };
  }

  const findingMatch = text.match(/^finding\s+add\s+(\S+)(?:\s+(.*))?$/i);
  if (findingMatch) {
    const rawType = findingMatch[1].toLowerCase();
    const findingType = FINDING_ALIASES[rawType];
    if (!findingType) {
      return {
        ok: false,
        error: `Unknown finding type: ${findingMatch[1]}. Use one of: ${FINDING_TYPES.join(', ')}`
      };
    }
    const defaults = findingDefaultSizeMm(findingType);
    const args = parseComponentArgs(findingMatch[2] ?? '', 2);
    const position = readPosition(args.options);
    if (position.error) return { ok: false, error: position.error };
    const lengthMm = args.numbers.length >= 1 ? args.numbers[0] : defaults.lengthMm;
    const wireDiameterMm = args.numbers.length >= 2 ? args.numbers[1] : defaults.wireDiameterMm;
    return {
      ok: true,
      command: {
        type: 'component.add',
        spec: {
          kind: 'finding',
          name: args.name || findingType,
          findingType,
          lengthMm,
          wireDiameterMm,
          holeDiameterMm: defaults.holeDiameterMm,
          position: position.position
        }
      } as any
    };
  }

  const removeMatch = text.match(/^component\s+(?:remove|delete|rm)\s+(\S+)$/i);
  if (removeMatch) {
    return { ok: true, command: { type: 'component.remove', componentId: removeMatch[1] } as any };
  }

  return undefined;
}

/**
 * E23 relation verbs: `relation wrap|tangent|concentric|symmetric|offset|length`
 * and `relation remove`. The ids are the object ids of the driver and target;
 * the sketch of a curve is resolved by the command layer.
 */
function parseRelationCommand(text: string): ParseResult | undefined {
  const match = text.match(/^relation\s+(\S+)(?:\s+(.*))?$/i);
  if (!match) return undefined;
  const verb = match[1].toLowerCase();
  const rest = (match[2] ?? '').trim();

  if (verb === 'remove' || verb === 'delete' || verb === 'rm') {
    if (!rest) return { ok: false, error: 'relation remove needs a relation id' };
    return { ok: true, command: { type: 'relation.remove', relationId: rest.split(/\s+/)[0] } as any };
  }

  const tokens = rest.split(/\s+/).filter(Boolean);
  const options: Record<string, string> = {};
  const ids: string[] = [];
  for (const token of tokens) {
    const option = token.match(/^([A-Za-z_]\w*)=(.*)$/);
    if (option) options[option[1].toLowerCase()] = option[2];
    else ids.push(token);
  }

  if (verb === 'wrap' || verb === 'tangent') {
    if (ids.length !== 2) return { ok: false, error: `relation ${verb} needs a component id and a curve id` };
    const clearanceMm = options.clearance === undefined ? undefined : Number(options.clearance);
    if (clearanceMm !== undefined && (!Number.isFinite(clearanceMm) || clearanceMm < 0)) {
      return { ok: false, error: 'relation clearance must be a non-negative number' };
    }
    const wireDiameterMm = options.wire === undefined ? undefined : Number(options.wire);
    if (wireDiameterMm !== undefined && (!Number.isFinite(wireDiameterMm) || wireDiameterMm <= 0)) {
      return { ok: false, error: 'relation wire must be a positive number' };
    }
    const cornerRadiusMm = options.corner === undefined ? undefined : Number(options.corner);
    if (cornerRadiusMm !== undefined && (!Number.isFinite(cornerRadiusMm) || cornerRadiusMm <= 0)) {
      return { ok: false, error: 'relation corner must be a positive number' };
    }
    if (verb === 'wrap') {
      if (wireDiameterMm === undefined) {
        return { ok: false, error: 'relation wrap needs wire=<diameter in mm>' };
      }
      return {
        ok: true,
        command: {
          type: 'relation.add',
          relation: {
            type: 'wrapAround',
            driver: { kind: 'component', id: ids[0] },
            target: { kind: 'curve', id: ids[1] },
            clearanceMm: clearanceMm ?? 0.2,
            wireDiameterMm,
            cornerRadiusMm
          }
        } as any
      };
    }
    return {
      ok: true,
      command: {
        type: 'relation.add',
        relation: {
          type: 'tangentTo',
          driver: { kind: 'component', id: ids[0] },
          target: { kind: 'curve', id: ids[1] },
          clearanceMm: clearanceMm ?? 0
        }
      } as any
    };
  }

  if (verb === 'concentric' || verb === 'symmetric') {
    if (ids.length !== 2) return { ok: false, error: `relation ${verb} needs two object ids` };
    if (verb === 'concentric') {
      return {
        ok: true,
        command: {
          type: 'relation.add',
          relation: {
            type: 'concentricWith',
            driver: { kind: 'component', id: ids[0] },
            target: { kind: 'component', id: ids[1] }
          }
        } as any
      };
    }
    const axis = (options.axis ?? 'x').toLowerCase();
    if (!['x', 'y'].includes(axis)) return { ok: false, error: 'relation symmetric axis must be x or y' };
    return {
      ok: true,
      command: {
        type: 'relation.add',
        relation: {
          type: 'symmetricTo',
          driver: { kind: 'curve', id: ids[0] },
          target: { kind: 'curve', id: ids[1] },
          axis: axis as 'x' | 'y'
        }
      } as any
    };
  }

  if (verb === 'offset') {
    if (ids.length < 2) return { ok: false, error: 'relation offset needs two curve ids' };
    const distanceMm = Number(ids[2]);
    if (!Number.isFinite(distanceMm) || distanceMm === 0) {
      return { ok: false, error: 'relation offset needs a non-zero distance in millimetres' };
    }
    return {
      ok: true,
      command: {
        type: 'relation.add',
        relation: {
          type: 'offsetFrom',
          driver: { kind: 'curve', id: ids[0] },
          target: { kind: 'curve', id: ids[1] },
          distanceMm
        }
      } as any
    };
  }

  if (verb === 'length' || verb === 'lengthequals') {
    if (ids.length !== 2) return { ok: false, error: `relation ${verb} needs two curve ids` };
    return {
      ok: true,
      command: {
        type: 'relation.add',
        relation: {
          type: 'lengthEquals',
          driver: { kind: 'curve', id: ids[0] },
          target: { kind: 'curve', id: ids[1] }
        }
      } as any
    };
  }

  return { ok: false, error: `Unknown relation verb: ${match[1]}. Use wrap, tangent, concentric, symmetric, offset, length or remove` };
}

/**
 * E24 group verbs: `group add|rename|lock|unlock|hide|show|delete|join|leave`.
 * The ids are the object ids of the members; the group id is the id of the
 * group object.
 */
function parseGroupCommand(text: string): ParseResult | undefined {
  const match = text.match(/^group\s+(\S+)(?:\s+(.*))?$/i);
  if (!match) return undefined;
  const verb = match[1].toLowerCase();
  const rest = (match[2] ?? '').trim();
  const tokens = rest.split(/\s+/).filter(Boolean);

  if (verb === 'add' || verb === 'new') {
    if (tokens.length === 0) return { ok: false, error: 'group add needs a name' };
    const name = tokens[0];
    return {
      ok: true,
      command: { type: 'group.add', name, memberIds: tokens.slice(1) } as any
    };
  }
  if (verb === 'rename') {
    if (tokens.length < 2) return { ok: false, error: 'group rename needs a group id and a name' };
    return {
      ok: true,
      command: { type: 'group.rename', groupId: tokens[0], name: tokens.slice(1).join(' ') } as any
    };
  }
  if (verb === 'lock' || verb === 'unlock') {
    if (tokens.length < 1) return { ok: false, error: `group ${verb} needs a group id` };
    return {
      ok: true,
      command: { type: 'group.setLocked', groupId: tokens[0], locked: verb === 'lock' } as any
    };
  }
  if (verb === 'hide' || verb === 'show') {
    if (tokens.length < 1) return { ok: false, error: `group ${verb} needs a group id` };
    return {
      ok: true,
      command: { type: 'group.setVisible', groupId: tokens[0], visible: verb === 'show' } as any
    };
  }
  if (verb === 'delete' || verb === 'remove' || verb === 'rm') {
    if (tokens.length < 1) return { ok: false, error: 'group delete needs a group id' };
    return { ok: true, command: { type: 'group.delete', groupId: tokens[0] } as any };
  }
  if (verb === 'join' || verb === 'addmembers') {
    if (tokens.length < 2) return { ok: false, error: `group ${verb} needs a group id and member ids` };
    return {
      ok: true,
      command: { type: 'group.addMembers', groupId: tokens[0], memberIds: tokens.slice(1) } as any
    };
  }
  if (verb === 'leave' || verb === 'removemembers') {
    if (tokens.length < 2) return { ok: false, error: `group ${verb} needs a group id and member ids` };
    return {
      ok: true,
      command: { type: 'group.removeMembers', groupId: tokens[0], memberIds: tokens.slice(1) } as any
    };
  }
  return {
    ok: false,
    error: `Unknown group verb: ${match[1]}. Use add, rename, lock, unlock, hide, show, join, leave or delete`
  };
}

/**
 * E26 library and technique verbs.
 *
 *   - `library add <kind> <name> [key=value …]` saves a part as a library
 *     entry; `library remove <id>` takes it out again.
 *   - `recipe <id> [key=value …]` inserts a technique of the toolbox; the
 *     values are the numbers of the technique (for example `recipe
 *     rcp_bezel_stone stoneWidthMm=10`).
 */
function parseLibraryCommand(text: string): ParseResult | undefined {
  const libraryMatch = text.match(/^library\s+(\S+)(?:\s+(.*))?$/i);
  if (libraryMatch) {
    const verb = libraryMatch[1].toLowerCase();
    const rest = (libraryMatch[2] ?? '').trim();
    if (verb === 'remove' || verb === 'rm' || verb === 'delete') {
      if (!rest) return { ok: false, error: 'library remove needs an entry id' };
      return { ok: true, command: { type: 'library.remove', libraryId: rest.split(/\s+/)[0] } as any };
    }
    if (verb === 'add' || verb === 'new' || verb === 'save') {
      const tokens = rest.split(/\s+/).filter(Boolean);
      if (tokens.length < 2) {
        return { ok: false, error: 'library add needs a kind and a name' };
      }
      const kind = tokens[0].toLowerCase();
      if (!LIBRARY_ENTRY_KINDS.includes(kind as LibraryEntryKind)) {
        return {
          ok: false,
          error: `Unknown library kind: ${tokens[0]}. Use one of: ${LIBRARY_ENTRY_KINDS.join(', ')}`
        };
      }
      const name = tokens[1];
      const params: Record<string, number | string> = {};
      const tags: string[] = [];
      let componentKind: 'stone' | 'bead' | 'finding' | undefined;
      let recipeId: string | undefined;
      let description: string | undefined;
      for (const token of tokens.slice(2)) {
        const keyValue = token.match(/^([A-Za-z_]\w*)=(.*)$/);
        if (!keyValue) {
          tags.push(token);
          continue;
        }
        const key = keyValue[1];
        const raw = keyValue[2];
        if (key === 'tag' || key === 'tags') {
          tags.push(...raw.split(',').map((tag) => tag.trim()).filter(Boolean));
          continue;
        }
        if (key === 'description' || key === 'note') {
          description = raw;
          continue;
        }
        if (key === 'recipe') {
          recipeId = raw;
          continue;
        }
        const numeric = Number(raw);
        params[key] = Number.isFinite(numeric) && raw.trim() !== '' ? numeric : raw;
      }
      if (LIBRARY_COMPONENT_KINDS.includes(kind as LibraryEntryKind)) {
        componentKind = kind as 'stone' | 'bead' | 'finding';
      }
      return {
        ok: true,
        command: {
          type: 'library.add',
          kind: kind as LibraryEntryKind,
          name,
          tags,
          params,
          componentKind,
          recipeId,
          description
        } as any
      };
    }
    return {
      ok: false,
      error: `Unknown library verb: ${libraryMatch[1]}. Use add or remove`
    };
  }

  const recipeMatch = text.match(/^recipe\s+(\S+)(?:\s+(.*))?$/i);
  if (recipeMatch) {
    const recipeId = recipeMatch[1];
    if (!recipeById(recipeId)) {
      return {
        ok: false,
        error: `Unknown technique: ${recipeId}. Use one of: ${RECIPES.map((recipe) => recipe.id).join(', ')}`
      };
    }
    const rest = (recipeMatch[2] ?? '').trim();
    const params: Record<string, number> = {};
    let position: { x: number; y: number } | undefined;
    if (rest) {
      for (const token of rest.split(/\s+/).filter(Boolean)) {
        const keyValue = token.match(/^([A-Za-z_]\w*)=(.+)$/);
        if (!keyValue) {
          return { ok: false, error: `Expected key=value pairs, got: ${token}` };
        }
        const key = keyValue[1];
        const raw = keyValue[2];
        if (key === 'x' || key === 'y') {
          const value = Number(raw);
          if (!Number.isFinite(value)) return { ok: false, error: `recipe ${key}= needs a number` };
          const base = position ?? { x: 0, y: 0 };
          position = key === 'x' ? { x: value, y: base.y } : { x: base.x, y: value };
          continue;
        }
        const value = Number(raw);
        if (!Number.isFinite(value)) {
          return { ok: false, error: `recipe ${key}= needs a number` };
        }
        params[key] = value;
      }
    }
    return {
      ok: true,
      command: { type: 'recipe.insert', recipeId, params, position } as any
    };
  }

  return undefined;
}

/**
 * E27 — the sketch-first verbs.
 *
 *   - `underlay <dataUrl> [mmPerPx=…] [opacity=…] [locked=…]` places a
 *     reference image under the active sketch; `underlay remove` takes it
 *     away again.
 *   - `stroke x1 y1 x2 y2 … [spacing=…]` fits a freehand trail into a chain
 *     of Bézier curves and adds it to the active sketch.
 *   - `trace <componentId> curve <curveId>` traces a drawn silhouette into
 *     the outline of a component; `trace <componentId> points x1 y1 …` does
 *     the same from contour points.
 */
function parseSketchFirstCommand(text: string): ParseResult | undefined {
  const underlayMatch = text.match(/^underlay\s+(.*)$/i);
  if (underlayMatch) {
    const rest = underlayMatch[1].trim();
    if (!rest || /^(remove|rm|delete|off)$/i.test(rest)) {
      return { ok: true, command: { type: 'sketch.setUnderlay', sketchId: ACTIVE, underlay: null } as any };
    }
    const tokens = rest.split(/\s+/).filter(Boolean);
    const dataUrl = tokens[0];
    if (!/^(data:|https?:)/i.test(dataUrl)) {
      return { ok: false, error: 'underlay needs an image data URL (data:image/…)' };
    }
    const underlay: Record<string, unknown> = { dataUrl, mmPerPx: 0.1, opacity: 0.6, locked: false };
    for (const token of tokens.slice(1)) {
      const keyValue = token.match(/^([A-Za-z_]\w*)=(.*)$/);
      if (!keyValue) return { ok: false, error: `Expected key=value pairs, got: ${token}` };
      const key = keyValue[1].toLowerCase();
      const raw = keyValue[2];
      if (key === 'locked') {
        underlay.locked = raw === 'true' || raw === '1' || raw === 'yes';
        continue;
      }
      const value = Number(raw);
      if (!Number.isFinite(value)) return { ok: false, error: `underlay ${key}= needs a number` };
      if (key === 'mmperpx' || key === 'scale') underlay.mmPerPx = value;
      else if (key === 'opacity') underlay.opacity = value;
      else if (key === 'x' || key === 'y') {
        const origin = (underlay.originMm as { x: number; y: number } | undefined) ?? { x: 0, y: 0 };
        origin[key] = value;
        underlay.originMm = origin;
      } else if (key === 'w' || key === 'h') {
        underlay[key === 'w' ? 'pixelWidth' : 'pixelHeight'] = value;
      } else {
        return { ok: false, error: `Unknown underlay option: ${key}` };
      }
    }
    return { ok: true, command: { type: 'sketch.setUnderlay', sketchId: ACTIVE, underlay } as any };
  }

  const strokeMatch = text.match(/^stroke\s+(.+)$/i);
  if (strokeMatch) {
    const coordinates: number[] = [];
    let spacing = 4;
    for (const token of strokeMatch[1].trim().split(/\s+/).filter(Boolean)) {
      const keyValue = token.match(/^([A-Za-z_]\w*)=(.*)$/);
      if (keyValue) {
        if (keyValue[1].toLowerCase() !== 'spacing') {
          return { ok: false, error: `Unknown stroke option: ${keyValue[1]}` };
        }
        const value = Number(keyValue[2]);
        if (!Number.isFinite(value) || value <= 0) return { ok: false, error: 'stroke spacing= needs a positive number' };
        spacing = value;
        continue;
      }
      const value = Number(token);
      if (!Number.isFinite(value)) return { ok: false, error: `stroke expects numbers, got: ${token}` };
      coordinates.push(value);
    }
    if (coordinates.length < 4) return { ok: false, error: 'stroke needs at least two coordinates' };
    if (coordinates.length % 2 !== 0) return { ok: false, error: 'stroke needs an even number of coordinates' };
    const pairs: { x: number; y: number }[] = [];
    for (let i = 0; i < coordinates.length; i += 2) {
      pairs.push({ x: coordinates[i], y: coordinates[i + 1] });
    }
    const segments = fitSpline(pairs, { maxSegmentLengthMm: spacing });
    if (segments.length === 0) return { ok: false, error: 'stroke needs at least two different points' };
    return {
      ok: true,
      command: {
        type: 'stroke.add',
        sketchId: ACTIVE,
        curves: segments.map((segment) => ({ kind: segment.type, segment }))
      } as any
    };
  }

  const traceMatch = text.match(/^trace\s+(\S+)\s+(.*)$/i);
  if (traceMatch) {
    const componentId = traceMatch[1];
    const tokens = traceMatch[2].trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return { ok: false, error: 'trace needs a source: curve or points' };
    const kind = tokens[0].toLowerCase();
    const options: Record<string, number> = {};
    const rest: string[] = [];
    for (const token of tokens.slice(1)) {
      const keyValue = token.match(/^([A-Za-z_]\w*)=(.*)$/);
      if (keyValue) {
        const value = Number(keyValue[2]);
        if (!Number.isFinite(value)) return { ok: false, error: `trace ${keyValue[1]}= needs a number` };
        options[keyValue[1].toLowerCase()] = value;
        continue;
      }
      rest.push(token);
    }
    if (kind === 'curve') {
      if (rest.length === 0) return { ok: false, error: 'trace curve needs a curve id' };
      return {
        ok: true,
        command: {
          type: 'component.trace',
          componentId,
          sketchId: ACTIVE,
          source: { kind: 'curve', curveId: rest[0] },
          thresholdMm: options.threshold,
          toleranceMm: options.tolerance
        } as any
      };
    }
    if (kind === 'points') {
      const values = rest.map(Number);
      if (values.some((value) => !Number.isFinite(value)) || values.length < 6 || values.length % 2 !== 0) {
        return { ok: false, error: 'trace points needs an even number of at least six coordinates' };
      }
      const points: { x: number; y: number }[] = [];
      for (let i = 0; i < values.length; i += 2) points.push({ x: values[i], y: values[i + 1] });
      return {
        ok: true,
        command: {
          type: 'component.trace',
          componentId,
          source: { kind: 'points', points },
          thresholdMm: options.threshold,
          toleranceMm: options.tolerance
        } as any
      };
    }
    return { ok: false, error: `Unknown trace source: ${kind}. Use curve or points` };
  }

  return undefined;
}

/** Sub-commands of `weave …` on the command line. */
const WEAVE_SUBCOMMANDS = new Set([
  'generate',
  'new',
  'param',
  'set',
  'edit',
  'place',
  'transform',
  'batch',
  'resolve',
  'reset',
  'remove',
  'rm'
]);

/** Recipe parameters that can be changed from the command line. */
const WEAVE_PARAM_KEYS: Record<string, string> = {
  width: 'widthMm',
  height: 'heightMm',
  ends: 'endCount',
  picks: 'pickCount',
  base: 'baseWireMm',
  weavewire: 'weaveWireMm',
  weave: 'weaveWireMm',
  bend: 'bendFactor',
  clearance: 'clearanceMm',
  tail: 'tailMm',
  cylinder: 'cylinderRadiusMm',
  strands: 'strandCount',
  strandwire: 'strandWireMm',
  core: 'coreWireMm',
  lay: 'layLengthMm',
  length: 'lengthMm',
  whipwire: 'whipWireMm',
  pitch: 'pitchMm',
  turns: 'turns',
  coretail: 'coreTailMm',
  stackpitch: 'stackPitchMm',
  neststep: 'nestStepMm'
};

/** The techniques the command line can build. */
const WEAVE_TECHNIQUE_IDS = new Set(['weave', 'shape', 'cord', 'whip']);

/** The shapes a woven shape can be cut from on the command line. */
const WEAVE_SHAPE_IDS = new Set(['circle', 'rect', 'polygon', 'star']);

type WeaveCliResult = { ok: true; command: any } | { ok: false; error: string };

/** `weave width=… height=… warp=… weft=… wire=… [pattern=…]` — creates a weave. */
function parseWeaveGenerate(rest: string): WeaveCliResult {
  const kv = parseKeyValues(rest);
  if (!kv.ok) return { ok: false, error: kv.error };
  const technique = (kv.values.technique ?? 'weave').toLowerCase();
  if (!WEAVE_TECHNIQUE_IDS.has(technique)) {
    return { ok: false, error: `Unknown technique: ${kv.values.technique}. Known: ${[...WEAVE_TECHNIQUE_IDS].join(', ')}` };
  }
  const required = technique === 'weave'
    ? (['width', 'height', 'warp', 'weft', 'wire'] as const)
    : technique === 'cord'
      ? (['length', 'wire'] as const)
      : technique === 'shape'
        ? ([] as const)
        : (['wire', 'pitch', 'turns'] as const);
  for (const key of required) {
    if (kv.values[key] === undefined) return { ok: false, error: `weave requires ${key}=...` };
  }
  const pattern = (kv.values.pattern ?? (technique === 'shape' ? 'twill2' : 'plain')).toLowerCase();
  const v2Keys = [
    'base',
    'weavewire',
    'bend',
    'clearance',
    'tail',
    'cylinder',
    'seed',
    'draft',
    'bow',
    'v2',
    'strands',
    'strandwire',
    'core',
    'lay',
    'length',
    'whipwire',
    'pitch',
    'turns',
    'coretail',
    'technique',
    'mode',
    'layout',
    'stackpitch',
    'neststep',
    'follow',
    'shape',
    'r',
    'w',
    'h',
    'sides',
    'points',
    'rinner',
    'bases',
    'stations'
  ];
  const wantsV2 = v2Keys.some((key) => kv.values[key] !== undefined) || !['plain', 'twill2'].includes(pattern);
  if (wantsV2) {
    if (!findPattern(pattern)) {
      return { ok: false, error: `Unknown weave pattern: ${pattern}. Known: ${patternIds().join(', ')}` };
    }
    let draft: WeaveDraft | undefined;
    if (kv.values.draft !== undefined) {
      try {
        draft = parseDraft(kv.values.draft);
      } catch (error) {
        return { ok: false, error: `Bad weaving draft: ${error instanceof Error ? error.message : String(error)}` };
      }
    }
    const numbers: Record<string, number> = {};
    for (const key of [
      'base',
      'weavewire',
      'weave',
      'bend',
      'clearance',
      'tail',
      'cylinder',
      'seed',
      'strands',
      'strandwire',
      'core',
      'lay',
      'length',
      'whipwire',
      'pitch',
      'turns',
      'coretail',
      'stackpitch',
      'neststep',
      'r',
      'w',
      'h',
      'sides',
      'points',
      'rinner'
    ]) {
      if (kv.values[key] === undefined) continue;
      const value = Number(kv.values[key]);
      if (!Number.isFinite(value)) return { ok: false, error: `weave parameter ${key} must be numeric` };
      numbers[key] = value;
    }
    const bow = kv.values.bow === undefined ? undefined : kv.values.bow.toLowerCase() === 'true';
    const layDirection = kv.values.laydirection === undefined ? undefined : kv.values.laydirection.toLowerCase() === 'left' ? -1 : 1;
    const mode = kv.values.mode?.toLowerCase();
    if (mode !== undefined && mode !== 'threading' && mode !== 'crossing') {
      return { ok: false, error: 'weave parameter mode must be threading or crossing' };
    }
    const layout = kv.values.layout?.toLowerCase();
    if (layout !== undefined && layout !== 'fill' && layout !== 'outline') {
      return { ok: false, error: 'weave parameter layout must be fill or outline' };
    }
    const follow = kv.values.follow === undefined ? undefined : kv.values.follow.toLowerCase() === 'true';
    let outline: ShapeOutline | undefined;
    if (technique === 'shape') {
      const shape = (kv.values.shape ?? 'circle').toLowerCase();
      if (!WEAVE_SHAPE_IDS.has(shape)) {
        return { ok: false, error: `Unknown shape: ${kv.values.shape}. Known: ${[...WEAVE_SHAPE_IDS].join(', ')}` };
      }
      const radius = numbers.r ?? 20;
      try {
        outline =
          shape === 'circle'
            ? circleOutline(radius)
            : shape === 'rect'
              ? outlineFromShape('rect', { cx: 0, cy: 0, w: numbers.w ?? radius * 2, h: numbers.h ?? radius * 2 })
              : shape === 'polygon'
                ? outlineFromShape('polygon', { cx: 0, cy: 0, r: radius, sides: numbers.sides ?? 6 })
                : outlineFromShape('star', {
                    cx: 0,
                    cy: 0,
                    r: radius,
                    rInner: numbers.rinner ?? radius / 2,
                    points: numbers.points ?? 5
                  });
      } catch (error) {
        return { ok: false, error: `Bad shape: ${error instanceof Error ? error.message : String(error)}` };
      }
    }
    const wireDiameter = Number(kv.values.wire ?? numbers.base ?? 1);
    const baseWire = numbers.base ?? wireDiameter;
    const weaveWire = numbers.weavewire ?? numbers.weave ?? (technique === 'shape' ? wireDiameter * 0.8 : wireDiameter);
    // New shape creations are fill by default; the envelope carries the layout
    // so the model does not have to infer it. Legacy envelopes omit it and
    // replay the pre-M5 outline path.
    const resolvedLayout = technique === 'shape' ? (layout ?? 'fill') : layout;
    return {
      ok: true,
      command: {
        type: 'weave.generate',
        version: 2,
        name: kv.values.name,
        widthMm: Number(kv.values.width ?? 0) || (numbers.length ?? 0),
        heightMm: Number(kv.values.height ?? 0) || (numbers.length ?? 0),
        warpCount: Number(kv.values.warp ?? kv.values.bases ?? 0) || (numbers.strands ?? (technique === 'shape' ? 3 : 1)),
        weftCount: Number(kv.values.weft ?? kv.values.stations ?? 0) || (numbers.turns ?? (technique === 'shape' ? 20 : 1)),
        wireDiameterMm: wireDiameter,
        pattern: pattern as PatternId,
        baseWireMm: baseWire,
        weaveWireMm: weaveWire,
        bendFactor: numbers.bend,
        clearanceMm: numbers.clearance,
        tailMm: numbers.tail,
        cylinderRadiusMm: numbers.cylinder,
        seed: numbers.seed,
        allowBow: bow,
        draft,
        technique: technique as 'weave' | 'shape' | 'cord' | 'whip',
        strandCount: numbers.strands,
        strandWireMm: numbers.strandwire ?? (technique === 'cord' ? Number(kv.values.wire) : undefined),
        coreWireMm: numbers.core,
        layLengthMm: numbers.lay,
        lengthMm: numbers.length,
        layDirection,
        whipWireMm: numbers.whipwire ?? (technique === 'whip' ? Number(kv.values.wire) : undefined),
        pitchMm: numbers.pitch,
        turns: numbers.turns,
        coreTailMm: numbers.coretail,
        shapeMode: mode as 'threading' | 'crossing' | undefined,
        layout: resolvedLayout as 'fill' | 'outline' | undefined,
        stackPitchMm: numbers.stackpitch,
        nestStepMm: numbers.neststep,
        followSketch: follow,
        outline
      }
    };
  }
  if (!['plain', 'twill2'].includes(pattern)) return { ok: false, error: `Unsupported weave pattern: ${pattern}` };
  return {
    ok: true,
    command: {
      type: 'weave.generate',
      name: kv.values.name,
      widthMm: Number(kv.values.width),
      heightMm: Number(kv.values.height),
      warpCount: Number(kv.values.warp),
      weftCount: Number(kv.values.weft),
      wireDiameterMm: Number(kv.values.wire),
      pattern
    }
  };
}

/** `weave param <id> width=… base=… [pattern=…|seed=…|draft=…]` — changes the recipe. */
function parseWeaveParam(args: string): WeaveCliResult {
  const split = args.match(/^(\S+)\s+([\s\S]+)$/);
  if (!split) return { ok: false, error: 'weave param expects a weave id and key=value pairs' };
  const weaveId = split[1];
  const kv = parseKeyValues(split[2]);
  if (!kv.ok) return { ok: false, error: kv.error };
  const changes: Record<string, unknown> = {};
  let source: any;
  for (const [key, raw] of Object.entries(kv.values)) {
    const target = WEAVE_PARAM_KEYS[key];
    if (target) {
      if (target === 'cylinderRadiusMm' && (raw === '' || raw.toLowerCase() === 'flat' || raw.toLowerCase() === 'none')) {
        changes[target] = null;
        continue;
      }
      const value = Number(raw);
      if (!Number.isFinite(value)) return { ok: false, error: `weave parameter ${key} must be numeric` };
      changes[target] = value;
      continue;
    }
    if (key === 'bow') {
      changes.allowBow = raw.toLowerCase() === 'true';
      continue;
    }
    if (key === 'pattern') {
      const pattern = raw.toLowerCase();
      if (!findPattern(pattern)) {
        return { ok: false, error: `Unknown weave pattern: ${raw}. Known: ${patternIds().join(', ')}` };
      }
      source = { kind: 'library', patternId: pattern };
      continue;
    }
    if (key === 'seed') {
      const seed = Number(raw);
      if (!Number.isFinite(seed)) return { ok: false, error: 'weave parameter seed must be numeric' };
      source = { kind: 'random', seed };
      continue;
    }
    if (key === 'draft') {
      try {
        source = { kind: 'draft', draft: parseDraft(raw) };
      } catch (error) {
        return { ok: false, error: `Bad weaving draft: ${error instanceof Error ? error.message : String(error)}` };
      }
      continue;
    }
    if (key === 'technique') {
      const technique = raw.toLowerCase();
      if (!WEAVE_TECHNIQUE_IDS.has(technique)) {
        return { ok: false, error: `Unknown technique: ${raw}. Known: ${[...WEAVE_TECHNIQUE_IDS].join(', ')}` };
      }
      changes.technique = technique;
      continue;
    }
    if (key === 'laydirection') {
      changes.layDirection = raw.toLowerCase() === 'left' ? -1 : 1;
      continue;
    }
    if (key === 'mode') {
      const mode = raw.toLowerCase();
      if (mode !== 'threading' && mode !== 'crossing') {
        return { ok: false, error: 'weave parameter mode must be threading or crossing' };
      }
      changes.shapeMode = mode;
      continue;
    }
    if (key === 'layout') {
      const layout = raw.toLowerCase();
      if (layout !== 'fill' && layout !== 'outline') {
        return { ok: false, error: 'weave parameter layout must be fill or outline' };
      }
      changes.layout = layout;
      continue;
    }
    if (key === 'follow') {
      changes.followSketch = raw.toLowerCase() === 'true';
      continue;
    }
    return { ok: false, error: `Unknown weave parameter: ${key}` };
  }
  if (Object.keys(changes).length === 0 && !source) {
    return { ok: false, error: 'weave param expects at least one parameter' };
  }
  return { ok: true, command: { type: 'weave.setParam', weaveId, changes, source } };
}

/** `weave edit <id> flip=0:1 state=D` — one hand-made change on top of the recipe. */
function parseWeaveEdit(args: string): WeaveCliResult {
  const split = args.match(/^(\S+)\s+([\s\S]+)$/);
  if (!split) return { ok: false, error: 'weave edit expects a weave id and key=value pairs' };
  const weaveId = split[1];
  const kv = parseKeyValues(split[2]);
  if (!kv.ok) return { ok: false, error: kv.error };
  const cell = (value: string): { pick: number; end: number } | null => {
    const parts = value.split(':');
    if (parts.length !== 2) return null;
    const pick = Number(parts[0]);
    const end = Number(parts[1]);
    if (!Number.isInteger(pick) || !Number.isInteger(end)) return null;
    return { pick, end };
  };
  const index = (value: string): number | null => {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : null;
  };
  let patch: any = null;
  if (kv.values.strand !== undefined) {
    const strandKey = kv.values.strand;
    if (!/^(base|weft)(Added)?:\d+$/.test(strandKey) && !strandKey.startsWith('add:')) {
      return { ok: false, error: 'weave edit strand expects a key like base:2, weft:3 or add:<id>' };
    }
    const numbers = (value: string): number[] => value.split(',').map((part) => Number(part.trim()));
    if (kv.values.pull !== undefined) {
      const parts = numbers(kv.values.pull);
      if (parts.length < 4 || parts.some((value) => !Number.isFinite(value))) {
        return { ok: false, error: 'weave edit pull expects t,dx,dy,dz[,falloff] — e.g. pull=0.5,0,0,2,6' };
      }
      const [t, dxMm, dyMm, dzMm, falloffMm] = parts;
      patch = {
        kind: 'pullStrand',
        strandKey,
        t,
        dxMm,
        dyMm,
        dzMm,
        ...(falloffMm === undefined ? {} : { falloffMm })
      };
    } else if (kv.values.move !== undefined) {
      const parts = numbers(kv.values.move);
      if (parts.length !== 3 || parts.some((value) => !Number.isFinite(value))) {
        return { ok: false, error: 'weave edit move expects dx,dy,dz in mm — e.g. move=0,0,2' };
      }
      patch = { kind: 'moveStrand', strandKey, dxMm: parts[0], dyMm: parts[1], dzMm: parts[2] };
    } else {
      return { ok: false, error: 'weave edit strand needs move=dx,dy,dz or pull=t,dx,dy,dz[,falloff]' };
    }
  } else if (kv.values.flip !== undefined) {
    const target = cell(kv.values.flip);
    if (!target) return { ok: false, error: 'weave edit flip expects pick:end, e.g. flip=0:1' };
    const state = (kv.values.state ?? '').toUpperCase();
    if (state !== 'U' && state !== 'D') return { ok: false, error: 'weave edit flip needs state=U or state=D' };
    patch = { kind: 'flipCell', pick: target.pick, end: target.end, state };
  } else if (kv.values.move !== undefined) {
    const target = cell(kv.values.move);
    if (!target) return { ok: false, error: 'weave edit move expects pick:end, e.g. move=0:1' };
    const xMm = Number(kv.values.x);
    const yMm = Number(kv.values.y);
    if (!Number.isFinite(xMm) || !Number.isFinite(yMm)) {
      return { ok: false, error: 'weave edit move needs x=… and y=… in mm' };
    }
    patch = { kind: 'moveCrossing', pick: target.pick, end: target.end, xMm, yMm };
  } else if (kv.values.base !== undefined) {
    const end = index(kv.values.base);
    if (end === null) return { ok: false, error: 'weave edit base expects a base wire index' };
    const offsetMm = Number(kv.values.offset);
    if (!Number.isFinite(offsetMm)) return { ok: false, error: 'weave edit base needs offset=… in mm' };
    patch = { kind: 'moveBaseWire', end, offsetMm };
  } else if (kv.values.addpick !== undefined) {
    const at = index(kv.values.addpick);
    if (at === null) return { ok: false, error: 'weave edit addpick expects an index' };
    const row = (kv.values.row ?? '').toUpperCase();
    if (!/^[UD]+$/.test(row)) return { ok: false, error: 'weave edit addpick needs row=U…/D…' };
    patch = { kind: 'addPick', index: at, row };
  } else if (kv.values.addend !== undefined) {
    const at = index(kv.values.addend);
    if (at === null) return { ok: false, error: 'weave edit addend expects an index' };
    const column = (kv.values.column ?? '').toUpperCase();
    if (!/^[UD]+$/.test(column)) return { ok: false, error: 'weave edit addend needs column=U…/D…' };
    patch = { kind: 'addEnd', index: at, column };
  } else if (kv.values.removepick !== undefined) {
    const pick = index(kv.values.removepick);
    if (pick === null) return { ok: false, error: 'weave edit removepick expects a pick index' };
    patch = { kind: 'removePick', pick };
  } else if (kv.values.removeend !== undefined) {
    const end = index(kv.values.removeend);
    if (end === null) return { ok: false, error: 'weave edit removeend expects a base wire index' };
    patch = { kind: 'removeEnd', end };
  } else if (kv.values.removepath !== undefined) {
    patch = { kind: 'removePath', additionId: kv.values.removepath };
  } else if (kv.values.station !== undefined) {
    const station = index(kv.values.station);
    if (station === null) return { ok: false, error: 'weave edit station expects a station number' };
    const enabled = kv.values.on === undefined ? true : kv.values.on.toLowerCase() === 'true';
    patch = { kind: 'setStation', station, enabled };
  } else if (kv.values.loop !== undefined || kv.values.wave !== undefined) {
    const end = index(kv.values.wire ?? '0');
    if (end === null) return { ok: false, error: 'weave edit loop needs wire=<base wire number>' };
    if (kv.values.loop !== undefined) {
      const radius = Number(kv.values.loop);
      if (!Number.isFinite(radius) || radius <= 0) {
        return { ok: false, error: 'weave edit loop needs a radius in mm — e.g. loop=2' };
      }
      const at = kv.values.at === undefined ? 0.25 : Number(kv.values.at);
      if (!Number.isFinite(at)) return { ok: false, error: 'weave edit loop needs at=<0..1>' };
      patch = { kind: 'shapeWire', op: { end, kind: 'loop', t: at, radiusMm: radius } };
    } else {
      const amplitude = Number(kv.values.wave);
      if (!Number.isFinite(amplitude)) return { ok: false, error: 'weave edit wave needs an amplitude in mm — e.g. wave=1.5' };
      const span = kv.values.span === undefined ? 20 : Number(kv.values.span);
      if (!Number.isFinite(span) || span <= 0) return { ok: false, error: 'weave edit wave needs span=… in mm' };
      const at = kv.values.at === undefined ? 0.25 : Number(kv.values.at);
      if (!Number.isFinite(at)) return { ok: false, error: 'weave edit wave needs at=<0..1>' };
      patch = { kind: 'shapeWire', op: { end, kind: 'wave', t: at, amplitudeMm: amplitude, spanMm: span } };
    }
  }
  if (!patch) {
    return {
      ok: false,
      error:
        'weave edit expects one of flip=, move=, base=, addpick=, addend=, removepick=, removeend=, removepath=, station=, loop=, wave=, strand='
    };
  }
  return { ok: true, command: { type: 'weave.setOverride', weaveId, patch } };
}

/** `weave place <id> x=… y=… z=… rx=… ry=… rz=…` — moves and turns the weave as one object. */
function parseWeavePlace(args: string): WeaveCliResult {
  const split = args.match(/^(\S+)(?:\s+([\s\S]*))?$/);
  if (!split) return { ok: false, error: 'weave place expects a weave id and key=value pairs' };
  const weaveId = split[1];
  const rest = (split[2] ?? '').trim();
  if (rest.length === 0) return { ok: true, command: { type: 'weave.setPlacement', weaveId, reset: true } };
  const kv = parseKeyValues(rest);
  if (!kv.ok) return { ok: false, error: kv.error };
  const axis = (key: string): number | undefined | null => {
    if (kv.values[key] === undefined) return undefined;
    const value = Number(kv.values[key]);
    if (!Number.isFinite(value)) return null;
    return value;
  };
  const x = axis('x');
  const y = axis('y');
  const z = axis('z');
  const rx = axis('rx');
  const ry = axis('ry');
  const rz = axis('rz');
  if ([x, y, z, rx, ry, rz].some((value) => value === null)) {
    return { ok: false, error: 'weave place needs numbers in mm and degrees' };
  }
  const positionMm = x === undefined && y === undefined && z === undefined ? undefined : { x, y, z };
  const rotationDeg = rx === undefined && ry === undefined && rz === undefined ? undefined : { x: rx, y: ry, z: rz };
  if (!positionMm && !rotationDeg) {
    return { ok: false, error: 'weave place expects x=, y=, z=, rx=, ry= or rz=' };
  }
  return {
    ok: true,
    command: {
      type: 'weave.setPlacement',
      weaveId,
      ...(positionMm ? { positionMm } : {}),
      ...(rotationDeg ? { rotationDeg } : {})
    }
  };
}

/** `weave generate|param|edit|resolve|reset|remove …` */
function parseWeaveCommand(rest: string): WeaveCliResult | undefined {
  const match = rest.trim().match(/^(\S+)(?:\s+([\s\S]*))?$/);
  if (!match) return undefined;
  const sub = match[1].toLowerCase();
  const args = (match[2] ?? '').trim();
  if (sub === 'generate' || sub === 'new') return parseWeaveGenerate(args);
  if (sub === 'param' || sub === 'set') return parseWeaveParam(args);
  if (sub === 'edit') return parseWeaveEdit(args);
  if (sub === 'place' || sub === 'transform') return parseWeavePlace(args);
  if (sub === 'batch') {
    const [weaveId, batch] = args.split(/\s+/);
    if (!weaveId || !batch) return { ok: false, error: 'weave batch expects a weave id and a material batch id' };
    const materialBatchId = batch.toLowerCase() === 'none' ? undefined : batch;
    return { ok: true, command: { type: 'weave.setMaterialBatch', weaveId, materialBatchId } };
  }
  if (sub === 'resolve' || sub === 'reset' || sub === 'remove' || sub === 'rm') {
    const weaveId = args.split(/\s+/)[0];
    if (!weaveId) return { ok: false, error: `weave ${sub} expects a weave id` };
    if (sub === 'resolve') return { ok: true, command: { type: 'weave.resolve', weaveId } };
    if (sub === 'reset') return { ok: true, command: { type: 'weave.resolve', weaveId, clearOverrides: true } };
    return { ok: true, command: { type: 'weave.remove', weaveId } };
  }
  return undefined;
}

function parseKeyValues(input: string): { ok: true; values: Record<string, string> } | { ok: false; error: string } {
  const values: Record<string, string> = {};
  // Values may be quoted so they can carry spaces, e.g. name="Cuff weave".
  const pattern = /([A-Za-z_]\w*)=(?:"([^"]*)"|'([^']*)'|(\S+))/g;
  let consumed = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(input)) !== null) {
    const between = input.slice(consumed, match.index);
    if (between.trim().length > 0) {
      return { ok: false, error: `Expected key=value pairs, got: ${between.trim()}` };
    }
    const key = match[1].startsWith('raw_') || match[1].startsWith('derived_') ? match[1] : match[1].toLowerCase();
    values[key] = match[2] ?? match[3] ?? match[4];
    consumed = pattern.lastIndex;
  }
  const rest = input.slice(consumed);
  if (rest.trim().length > 0) return { ok: false, error: `Expected key=value pairs, got: ${rest.trim()}` };
  if (Object.keys(values).length === 0) return { ok: false, error: 'Expected at least one key=value pair' };
  return { ok: true, values };
}

function curveTokens(text: string, keyword: string, count: number): { ok: true; sketchId: string; nums: number[] } | { ok: false; error?: string } {
  const prefix = new RegExp(`^${keyword}\\s+(.+)$`, 'i');
  const match = text.match(prefix);
  if (!match) return { ok: false };
  const tokens = match[1].trim().split(/\s+/);
  let sketchId = ACTIVE;
  let rest = tokens;
  if (tokens[0]?.startsWith('sk_')) {
    sketchId = tokens[0];
    rest = tokens.slice(1);
  }
  if (rest.length !== count) return { ok: false, error: `${keyword} expects ${count} numbers${tokens[0]?.startsWith('sk_') ? ' after the sketch id' : ''}` };
  const nums = rest.map((token) => Number(token));
  if (nums.some((value) => !Number.isFinite(value))) return { ok: false, error: `${keyword} expects finite numbers` };
  return { ok: true, sketchId, nums };
}

export function withProject(command: ParseResult & { at: string }, projectId: ObjectId, activeSketchId?: ObjectId) {
  if (!command.ok) return command;
  const raw = command.command as any;
  const next = { ...raw, projectId, at: command.at };
  if (typeof next.sketchId === 'string' && next.sketchId === ACTIVE) {
    if (!activeSketchId) return { ok: false, error: 'No active sketch; run: sketch <name>', at: command.at } as any;
    next.sketchId = activeSketchId;
  }
  if (typeof next.sourceSketchId === 'string' && next.sourceSketchId === ACTIVE) {
    if (!activeSketchId) return { ok: false, error: 'No active sketch; run: sketch <name>', at: command.at } as any;
    next.sourceSketchId = activeSketchId;
  }
  return { ...command, command: next as Command };
}
