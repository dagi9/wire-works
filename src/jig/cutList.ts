import type { ObjectId } from '../domain/ids';
import type { Project } from '../domain/project';
import { arcLengthMm } from '../geometry/curves';
import { groupCurveIds, groupMemberRefs, namedWireSections } from '../domain/groups';
import { isComponentObject } from '../domain/components';

/**
 * E24 — the cut list, grouped by named section.
 *
 * A section is a group that holds wire paths ("earring hook", "stone frame",
 * "bail"). The cut list is the list of the sections: how much wire each one
 * needs and which parts it uses.
 *
 * E24 ships the grouping and the centreline length; E25 adds the trim
 * allowance, the wrap consumption and the stock recommendation.
 */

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
    for (const curveId of curveIds) {
      for (const sketch of Object.values(project.objects)) {
        if (sketch.type !== 'sketch') continue;
        const record = sketch.curves[curveId];
        if (!record) continue;
        centrelineLengthMm += arcLengthMm({
          id: record.id,
          kind: record.kind,
          closed: record.closed,
          segment: record.segment
        });
        if (record.segment.type === 'arc') bendCount += 1;
      }
    }
    const componentNames = groupMemberRefs(project, group)
      .filter((member) => member.kind === 'object' && isComponentObject(member.object))
      .map((member) => (member.kind === 'object' ? member.object.name : ''));
    entries.push({
      groupId: group.id,
      name: group.name,
      curveIds,
      centrelineLengthMm,
      componentNames,
      bendCount
    });
  }
  return entries;
}

/** The total wire length of the cut list (mm). */
export function cutListTotalLengthMm(entries: CutListEntry[]): number {
  return entries.reduce((sum, entry) => sum + entry.centrelineLengthMm, 0);
}
