import React, { useState } from 'react';
import {
  countWouldBlock,
  findingRequiresPhysicalTest,
  summariseFindings,
  type CheckFinding
} from '../domain/makeability';
import { severityColour } from './healthMarkers';

/**
 * E22 Design Health strip.
 *
 * A permanent piece of app chrome: how healthy the design is, always visible,
 * with every finding one click away from the entity that causes it. Nothing
 * blocks the maker yet — the app ships in advisory mode (E22-T9).
 */

export interface DesignHealthProps {
  findings: CheckFinding[];
  /** Called when the maker clicks a finding; usually selects the offending entity. */
  onSelect?: (finding: CheckFinding) => void;
}

function formatMeasure(finding: CheckFinding): string | null {
  if (finding.measure === undefined) return null;
  const unit = finding.unit ?? '';
  if (finding.expected === undefined) return `${finding.measure.toFixed(2)} ${unit}`.trim();
  return `${finding.measure.toFixed(2)} / ${finding.expected.toFixed(2)} ${unit}`.trim();
}

export function DesignHealth({ findings, onSelect }: DesignHealthProps) {
  const [expanded, setExpanded] = useState(false);
  const counts = summariseFindings(findings);
  const wouldBlock = countWouldBlock(findings);

  return (
    <div className="design-health" data-testid="design-health">
      <div className="row design-health-head">
        <strong>Design health</strong>
        <span className="spacer" />
        {findings.length === 0 ? (
          <span className="ok">All clear</span>
        ) : (
          <span className="mono" data-testid="design-health-total">
            {findings.length} finding{findings.length === 1 ? '' : 's'}
          </span>
        )}
      </div>

      <div className="row design-health-counts" data-testid="design-health-counts">
        <span data-severity="block">{wouldBlock} would block</span>
        <span data-severity="warn">{counts.warn} warning{counts.warn === 1 ? '' : 's'}</span>
        <span data-severity="info">{counts.info} info</span>
      </div>

      {findings.length > 0 && (
        <>
          <button
            className="design-health-toggle"
            data-testid="design-health-toggle"
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? 'Hide' : 'Show'} {findings.length} finding{findings.length === 1 ? '' : 's'}
          </button>

          {expanded && (
            <ul className="design-health-list" data-testid="design-health-list">
              {findings.map((finding) => {
                const measure = formatMeasure(finding);
                const key = `${finding.checkId}:${finding.entityId ?? 'project'}`;
                return (
                  <li key={key}>
                    <button
                      className="design-health-item"
                      data-testid="design-health-item"
                      data-check-id={finding.checkId}
                      data-severity={finding.severity}
                      data-entity-id={finding.entityId ?? ''}
                      onClick={() => onSelect?.(finding)}
                      title={finding.note}
                    >
                      <span className="design-health-dot" style={{ background: severityColour(finding.severity) }} />
                      <span className="design-health-body">
                        <span className="design-health-title">{finding.title}</span>
                        <span className="design-health-message">{finding.message}</span>
                        <span className="design-health-meta">
                          {finding.policySeverity === 'block' && finding.severity !== 'block' ? 'would block · ' : ''}
                          {measure ? `${measure} · ` : ''}
                          {finding.confidence}
                          {findingRequiresPhysicalTest(finding) ? ' · test piece' : ''}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
