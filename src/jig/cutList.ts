import type { ObjectId } from '../domain/ids';
import type { Project } from '../domain/project';
import { arcLengthMm } from '../geometry/curves';
import { groupCurveIds, groupMemberRefs, namedWireSections } from '../domain/groups';
import { isComponentObject } from '../domain/components';
import { wireCutLengthPrediction } from '../domain/wireMechanics';
import type { Prediction } from '../domain/confidence';
import { wrapConsumptionMm } from './benchWork';

/**
 * E25 — the cut list, grouped by named section.
 *
 * A section is a group that holds wire paths ("earring hook", "stone frame",
 * "bail"). The cut list is the list of the sections: how much wire each one
 * needs and which parts it uses.
 *
 * E24 shipped the centreline length. E25 adds the trim allowance, the wire
 * that a wrap consumes and the stock recommendation — and every number keeps
 * its confidence, so the maker knows which numbers are geometry and which are
 * workshop rules.
 */

/** The wire diameter used when a curve does not carry one (mm). */
export const DEFAULT_WIRE_DIAMETER_MM = 0.8;

/** The trim allowance of a section: the tails and the grip (mm). Heuristic. */
export const DEFAULT_TRIM_ALLOWANCE_MM = 10;

/** The wire the workshop buys (mm). */
export const STOCK_LENGTHS_MM: readonly number[] = [1000, 2000, 5000, 10000];

/** One named section of the cut list. */
export interface CutListEntry {
  groupId: ObjectId;
  name: string;
  /** The wire paths of the section. */
  curveIds: ObjectId[];
  /** The centreline length of the section (mm) — no trim allowance yet. */
  centrelineLengthMm: number;
  /** The parts the section uses. */
  componentNames: string[];
  /** The number of bends in the section (arcs and corners). */
  bendCount: number;
  /** The wire diameter of the section (mm). */
  wireDiameterMm: number;
  /** The wire that the wraps of the section consume (mm). */
  wrapConsumptionMm: number;
  /** The trim allowance of the section (mm) — a workshop rule. */
  trimAllowanceMm: number;
  /** The length of wire to cut for the section (mm). */
  cutLengthMm: number;
  /** Notes for the maker about the section (a wrap that may not show the whole wrap). */
  notes: string[];
  /** The prediction behind the cut length, with its confidence. */
  prediction: Prediction;
}

/** The wire the workshop buys for one diameter. */
export interface StockRecommendation {
  wireDiameterMm: number;
  /** The total length of wire the piece needs (mm). */
  totalLengthMm: number;
  /** The coil to buy (mm). */
  stockLengthMm: number;
  /** How much of the coil is left over (mm). */
  leftoverMm: number;
  confidence: 'Heuristic';
}

/**
 * The cut list of the project: one entry per named section.
 *
 * The sections keep the document order, so the list is stable between two
 * runs of the same document.
 */
export function cutListBySection(project: Project): CutListEntry[] {
  const entries: CutListEntry[] = [];
  for (const group of namedWireSections(project)) {
    const curveIds = groupCurveIds(project, group);
    let centrelineLengthMm = 0;
    let bendCount = 0;
    let wrapCount = 0;
    let wireDiameterMm = 0;
    const wrapLengthsMm: number[] = [];
    for (const curveId of curveIds) {
      for (const sketch of Object.values(project.objects)) {
        if (sketch.type !== 'sketch' || sketch.weaveOwner) continue;
        const record = sketch.curves[curveId];
        if (!record) continue;
        const lengthMm = arcLengthMm({
          id: record.id,
          kind: record.kind,
          closed: record.closed,
          segment: record.segment
        });
        centrelineLengthMm += lengthMm;
        if (record.segment.type === 'arc') bendCount += 1;
        if (record.closed) {
          wrapCount += 1;
          wrapLengthsMm.push(lengthMm);
        }
        wireDiameterMm = Math.max(wireDiameterMm, record.wireDiameterMm ?? 0);
      }
    }
    if (wireDiameterMm === 0) wireDiameterMm = DEFAULT_WIRE_DIAMETER_MM;
    const componentNames = groupMemberRefs(project, group)
      .filter((member) => member.kind === 'object' && isComponentObject(member.object))
      .map((member) => (member.kind === 'object' ? member.object.name : ''));
    // A wrap of three turns around the post of the section consumes this much
    // wire. The drawn path already carries the wire of the wrap, so it is not
    // added to the cut length again — it is used to check the drawing.
    const postDiameterMm = wireDiameterMm * 6;
    const wrapConsumption = wrapCount * wrapConsumptionMm(wireDiameterMm, postDiameterMm);
    const trimAllowanceMm = DEFAULT_TRIM_ALLOWANCE_MM;
    const notes: string[] = [];
    const oneWrap = wrapConsumptionMm(wireDiameterMm, postDiameterMm);
    for (const drawn of wrapLengthsMm) {
      if (drawn < oneWrap * 0.7) {
        notes.push(
          `The drawn wrap is ${drawn.toFixed(1)} mm; a 3-turn wrap around the post consumes ${oneWrap.toFixed(1)} mm — check that the path shows the whole wrap.`
        );
      }
    }
    const prediction = wireCutLengthPrediction(centrelineLengthMm, trimAllowanceMm);
    entries.push({
      groupId: group.id,
      name: group.name,
      curveIds,
      centrelineLengthMm,
      componentNames,
      bendCount,
      wireDiameterMm,
      wrapConsumptionMm: wrapConsumption,
      trimAllowanceMm,
      cutLengthMm: prediction.value,
      notes,
      prediction
    });
  }
  return entries;
}

/** The total wire length of the cut list (mm) — the centreline only. */
export function cutListTotalLengthMm(entries: CutListEntry[]): number {
  return entries.reduce((sum, entry) => sum + entry.centrelineLengthMm, 0);
}

/** The total wire to cut for the cut list (mm) — with the trim and the wraps. */
export function cutListTotalCutLengthMm(entries: CutListEntry[]): number {
  return entries.reduce((sum, entry) => sum + entry.cutLengthMm, 0);
}

/**
 * The stock recommendation: which coil to buy for every wire diameter of the
 * piece.
 *
 * The stock lengths are a workshop fact, so the recommendation is labelled
 * `Heuristic` — the maker may buy in metres or in spools.
 */
export function stockRecommendation(entries: CutListEntry[]): StockRecommendation[] {
  const byDiameter = new Map<number, number>();
  for (const entry of entries) {
    byDiameter.set(entry.wireDiameterMm, (byDiameter.get(entry.wireDiameterMm) ?? 0) + entry.cutLengthMm);
  }
  const recommendations: StockRecommendation[] = [];
  for (const [wireDiameterMm, totalLengthMm] of [...byDiameter.entries()].sort((a, b) => a[0] - b[0])) {
    const stockLengthMm = STOCK_LENGTHS_MM.find((length) => length >= totalLengthMm) ?? STOCK_LENGTHS_MM[STOCK_LENGTHS_MM.length - 1];
    recommendations.push({
      wireDiameterMm,
      totalLengthMm,
      stockLengthMm,
      leftoverMm: stockLengthMm - totalLengthMm,
      confidence: 'Heuristic'
    });
  }
  return recommendations;
}
