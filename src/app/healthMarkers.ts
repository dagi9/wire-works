import type { CheckEntityKind, CheckFinding, CheckSeverity } from '../domain/makeability';

/**
 * E22 design-health marker helpers.
 *
 * The canvas and the Design Health strip share one colour language, so a
 * finding looks the same wherever the maker meets it.
 */

export const SEVERITY_COLOURS: Record<CheckSeverity, string> = {
  block: '#ff5d5d',
  warn: '#ffd166',
  info: '#35c4dc'
};

export function severityColour(severity: CheckSeverity): string {
  return SEVERITY_COLOURS[severity] ?? SEVERITY_COLOURS.info;
}

export interface HealthMarker {
  finding: CheckFinding;
  entityId: string;
  entityKind: CheckEntityKind;
  severity: CheckSeverity;
  colour: string;
}

/**
 * One marker per (rule, entity) pair. Several findings on the same entity keep
 * the most severe one, so the canvas never stacks five markers on one curve.
 */
export function healthMarkers(findings: CheckFinding[]): HealthMarker[] {
  const rank: Record<CheckSeverity, number> = { block: 0, warn: 1, info: 2 };
  const byEntity = new Map<string, HealthMarker>();
  for (const finding of findings) {
    if (!finding.entityId) continue;
    if (finding.entityKind !== 'curve' && finding.entityKind !== 'component') continue;
    const key = `${finding.entityKind}:${finding.entityId}`;
    const current = byEntity.get(key);
    if (current && rank[current.severity] <= rank[finding.severity]) continue;
    byEntity.set(key, {
      finding,
      entityId: finding.entityId,
      entityKind: finding.entityKind,
      severity: finding.severity,
      colour: severityColour(finding.severity)
    });
  }
  return [...byEntity.values()];
}

/** The most severe finding reported for one entity, if any. */
export function worstSeverityFor(findings: CheckFinding[], entityId: string): CheckSeverity | null {
  const rank: Record<CheckSeverity, number> = { block: 0, warn: 1, info: 2 };
  let worst: CheckSeverity | null = null;
  for (const finding of findings) {
    if (finding.entityId !== entityId) continue;
    if (worst === null || rank[finding.severity] < rank[worst]) worst = finding.severity;
  }
  return worst;
}
