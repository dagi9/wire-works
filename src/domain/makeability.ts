import type { CurveSegment } from '../geometry/curves';
import { evaluateParameters, type EvaluatedParameter } from '../math/expressions';
import { requiresPhysicalTest, type CalculationConfidence } from './confidence';
import type { ObjectId } from './ids';
import type { CalibrationSet, WireBatch } from './material';
import type { Project } from './project';
import type { CalibrationMeasurement } from './validation';
import { projectCurvesOf, type ProjectCurve } from './projectCurves';
import {
  beadHolePassability,
  componentCollision,
  minBendRadius,
  noSolderJointAccess,
  pegBoardFeasibility,
  resinCavityConfinement,
  stoneClearance,
  symmetryMismatch,
  wireLengthShortfall,
  weaveUnverified,
  wrapFeasibility
} from './checks';

export type { ProjectCurve };

/**
 * E22 makeability engine (design health).
 *
 * Every rule is a registry entry. A check is a pure function over the project:
 * it reports findings only when its rule is violated. The registry is the first
 * plug-in seam of the app — E25 (jig v2) and E26 (library) will feed it too.
 *
 * Severity policy (roadmap decision):
 *   - `block` is reserved for physically impossible states;
 *   - everything else is a `warn`;
 *   - heuristic findings carry the `Heuristic` confidence label and say so.
 * The app ships in `advisory` mode: blocking rules are shown as warnings that
 * would block, so no check stops the maker yet (E22-T9).
 */

export type CheckSeverity = 'block' | 'warn' | 'info';

export type CheckEntityKind = 'curve' | 'component' | 'sketch' | 'strand' | 'weave' | 'jig' | 'project';

export interface CheckFinding {
  /** Registry id of the rule that produced the finding. */
  checkId: string;
  /** Effective severity after the enforcement policy. */
  severity: CheckSeverity;
  /** Severity the rule itself declares. */
  policySeverity: CheckSeverity;
  /** The offending entity, so the UI can select it. */
  entityId: ObjectId | null;
  entityKind: CheckEntityKind;
  title: string;
  message: string;
  /** Measured value that triggered the finding. */
  measure?: number;
  /** Value the rule expects. */
  expected?: number;
  unit?: string;
  confidence: CalculationConfidence;
  note?: string;
  /** Set by the engine: the finding needs a physical test piece before it is trusted. */
  requiresPhysicalTest?: boolean;
}

export interface CheckContext {
  project: Project;
  /** Evaluated project parameters (`wireDiameter`, …). */
  parameters: Record<string, EvaluatedParameter>;
  /** Default wire diameter in millimetres. */
  wireDiameterMm: number;
  /** Material batch in use (the first one), when the project has one. */
  batch?: WireBatch;
  calibration?: CalibrationSet;
  measurements?: Record<string, CalibrationMeasurement>;
}

export interface Check {
  id: string;
  title: string;
  /** Default severity of this rule (Appendix D of the roadmap). */
  severity: CheckSeverity;
  scope: 'wire' | 'component' | 'project';
  run: (ctx: CheckContext) => CheckFinding[];
}

export const DEFAULT_WIRE_DIAMETER_MM = 0.8;

/** The check registry (roadmap Appendix D). Every rule the app knows lives here;
 * the engine, the design-health UI and the canvas markers all read this list.
 */
export const CHECKS: Check[] = [
  minBendRadius,
  wireLengthShortfall,
  stoneClearance,
  beadHolePassability,
  resinCavityConfinement,
  componentCollision,
  symmetryMismatch,
  noSolderJointAccess,
  wrapFeasibility,
  pegBoardFeasibility,
  weaveUnverified
];

/** Registry ids of every rule, in registry order. */
export const CHECK_IDS: string[] = CHECKS.map((check) => check.id);

/** One rule by its registry id. */
export function checkById(id: string): Check | undefined {
  return CHECKS.find((check) => check.id === id);
}

/**
 * True when a finding has to be confirmed on a physical test piece before the
 * maker relies on it. Heuristic workshop rules always do; exact geometry does not.
 */
export function findingRequiresPhysicalTest(finding: CheckFinding): boolean {
  return finding.requiresPhysicalTest ?? requiresPhysicalTest(finding.confidence);
}

/** Build the context every check receives. */
export function makeabilityContext(project: Project): CheckContext {
  const parameters = evaluateParameters(project.parameters);
  const wireDiameterMm = parameters.wireDiameter?.value ?? DEFAULT_WIRE_DIAMETER_MM;
  const batch = Object.values(project.materials)[0];
  const calibration = Object.values(project.calibrations)[0];
  return {
    project,
    parameters,
    wireDiameterMm: Number.isFinite(wireDiameterMm) && wireDiameterMm > 0 ? wireDiameterMm : DEFAULT_WIRE_DIAMETER_MM,
    batch,
    calibration,
    measurements: project.measurements
  };
}

/**
 * `advisory` (default): a rule that would block is shown as a warning.
 * `enforced`: the rule severity is applied as is.
 */
export type EnforcementMode = 'advisory' | 'enforced';

export interface MakeabilityOptions {
  enforcement?: EnforcementMode;
  /** Only run these rule ids (default: all). */
  only?: string[];
}

/**
 * Effective severity of a finding under the enforcement policy.
 * In advisory mode a blocking rule is downgraded to a warning — it is still
 * reported as "would block" through `policySeverity`.
 */
export function effectiveSeverity(policySeverity: CheckSeverity, mode: EnforcementMode): CheckSeverity {
  if (mode === 'enforced') return policySeverity;
  return policySeverity === 'block' ? 'warn' : policySeverity;
}

/** Run every check over the project and return the findings, most severe first. */
export function runMakeability(project: Project, options: MakeabilityOptions = {}): CheckFinding[] {
  const mode: EnforcementMode = options.enforcement ?? 'advisory';
  const context = makeabilityContext(project);
  const findings: CheckFinding[] = [];
  for (const check of CHECKS) {
    if (options.only && !options.only.includes(check.id)) continue;
    for (const finding of check.run(context)) {
      findings.push({
        ...finding,
        severity: effectiveSeverity(finding.policySeverity, mode),
        requiresPhysicalTest: requiresPhysicalTest(finding.confidence)
      });
    }
  }
  const rank: Record<CheckSeverity, number> = { block: 0, warn: 1, info: 2 };
  return findings.sort((a, b) => {
    if (rank[a.severity] !== rank[b.severity]) return rank[a.severity] - rank[b.severity];
    if (a.checkId !== b.checkId) return a.checkId.localeCompare(b.checkId);
    return (a.entityId ?? '').localeCompare(b.entityId ?? '');
  });
}

/** Count findings by severity for the design-health strip. */
export function summariseFindings(findings: CheckFinding[]): { block: number; warn: number; info: number } {
  return {
    block: findings.filter((f) => f.severity === 'block').length,
    warn: findings.filter((f) => f.severity === 'warn').length,
    info: findings.filter((f) => f.severity === 'info').length
  };
}

/** How many findings a rule would block under the policy, ignoring the enforcement mode. */
export function countWouldBlock(findings: CheckFinding[]): number {
  return findings.filter((f) => f.policySeverity === 'block').length;
}
