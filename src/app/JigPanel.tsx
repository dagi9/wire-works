import React, { useState } from 'react';
import type { JigBoard, Peg } from '../domain/objects';

/**
 * E25 — the jig panel.
 *
 * The smart jig is only useful if the maker can read it: which peg is which,
 * what it does, how the work is ordered and what has to be done at the
 * bench. The panel shows the peg schedule of the selected jig, the derived
 * operation sequence and the bench steps with their confidence.
 */

export interface JigPanelProps {
  jig: JigBoard;
}

/** A readable name for a peg role. */
export function pegRoleLabel(role: string): string {
  switch (role) {
    case 'form':
      return 'Form';
    case 'corner':
      return 'Corner';
    case 'anchor':
      return 'Anchor';
    case 'wrapPost':
      return 'Wrap post';
    case 'mandrel':
      return 'Mandrel';
    case 'stop':
      return 'Stop';
    case 'depth':
      return 'Depth';
    default:
      return role;
  }
}

export function JigPanel({ jig }: JigPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const pegs = jig.pegIds.map((id) => jig.pegs[id]).filter((peg): peg is Peg => !!peg);
  const byRole = new Map<string, number>();
  for (const peg of pegs) byRole.set(peg.role, (byRole.get(peg.role) ?? 0) + 1);

  return (
    <div className="jig-panel">
      <div className="row">
        <strong>{jig.name}</strong>
        <span className="mono" style={{ marginLeft: 'auto' }}>
          {jig.widthMm.toFixed(0)}×{jig.heightMm.toFixed(0)} mm · {pegs.length} pegs
        </span>
      </div>
      <div className="row" style={{ color: 'var(--muted)' }}>
        {jig.generator === 'v2' ? 'Smart jig (v2)' : 'Sampled jig (v1)'}
        {jig.boardMaterial ? ` · ${jig.boardMaterial}` : ''}
      </div>

      <button className="jig-toggle" onClick={() => setExpanded((value) => !value)}>
        {expanded ? '▾' : '▸'} Peg schedule
      </button>
      {expanded && (
        <div className="jig-pegs">
          {[...byRole.entries()].map(([role, count]) => (
            <div key={role} className="row" style={{ color: 'var(--muted)' }}>
              <span>{pegRoleLabel(role)}</span>
              <span className="mono" style={{ marginLeft: 'auto' }}>×{count}</span>
            </div>
          ))}
          {pegs.map((peg, index) => (
            <div key={peg.id} className="jig-peg" title={peg.purposeNote ?? ''}>
              <span className="mono">
                {pegRoleLabel(peg.role)} #{index + 1}
              </span>
              <span className="mono">Ø{peg.diameterMm.toFixed(2)}</span>
              <span className="mono">
                {peg.xMm.toFixed(1)}, {peg.yMm.toFixed(1)}
              </span>
              <span className="mono">cut {peg.cutLengthMm.toFixed(0)}</span>
            </div>
          ))}
        </div>
      )}

      {jig.warnings && jig.warnings.length > 0 && (
        <>
          <h4>Warnings</h4>
          <ul className="jig-warnings">
            {jig.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </>
      )}

      <h4>Operations</h4>
      <ol className="jig-operations">
        {jig.operations.map((operation) => (
          <li key={operation.id}>
            <span className="mono jig-tool">{operation.tool}</span> {operation.description}
          </li>
        ))}
      </ol>

      {jig.benchSteps && jig.benchSteps.length > 0 && (
        <>
          <h4>Bench work</h4>
          <ol className="jig-bench">
            {jig.benchSteps.map((step) => (
              <li key={step.id}>
                <strong>{step.title}</strong> — {step.description}
                <div className="jig-reason">
                  {step.reason} <span className="mono jig-confidence">{step.confidence}</span>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
