import React, { useMemo, useState } from 'react';
import type { Command } from '../document/commands';
import type { ObjectId } from '../domain/ids';
import type { Project } from '../domain/project';
import { groupMemberRefs, isGroupObject } from '../domain/groups';
import type { GroupObject } from '../domain/objects';
import { isComponentObject } from '../domain/components';

/**
 * E24 — the group panel.
 *
 * A group is a named set of objects or wire paths: "earring hook", "stone
 * frame", "bail". The panel creates a group from the current selection, lists
 * the groups of the piece and offers the three things a maker needs while
 * working: rename, lock and hide.
 *
 * The panel is registered through the panel registry (invariant I13), so
 * `App.tsx` did not grow a new inline panel.
 */

export interface GroupPanelProps {
  project: Project;
  selectedIds: ObjectId[];
  dispatchCommand: (command: Command) => boolean;
  setSelection: (ids: ObjectId[]) => void;
}

/** A readable name for a member of a group. */
export function describeGroupMember(project: Project, memberId: ObjectId): string {
  const object = project.objects[memberId];
  if (object) {
    if (isGroupObject(object)) return `group · ${object.name}`;
    if (isComponentObject(object)) return `${object.type} · ${object.name}`;
    if (object.type === 'sketch') return `sketch · ${object.name}`;
    return object.type;
  }
  for (const sketchId of project.objectIds) {
    const sketch = project.objects[sketchId];
    if (!sketch || sketch.type !== 'sketch') continue;
    const curve = sketch.curves[memberId];
    if (curve) return `${sketch.name} · ${curve.kind} ${memberId.slice(-6)}`;
  }
  return memberId;
}

export function GroupPanel({ project, selectedIds, dispatchCommand, setSelection }: GroupPanelProps) {
  const groups = useMemo(
    () => project.objectIds.map((id) => project.objects[id]).filter((object): object is GroupObject => isGroupObject(object)),
    [project.objectIds, project.objects]
  );
  const [editing, setEditing] = useState<ObjectId | null>(null);
  const [draft, setDraft] = useState('');
  const [newName, setNewName] = useState(`Section ${groups.length + 1}`);

  const now = () => new Date().toISOString();

  const selectedMembers = selectedIds.filter((id) => !isGroupObject(project.objects[id]));

  const createGroup = () => {
    if (selectedMembers.length === 0) return;
    dispatchCommand({
      type: 'group.add',
      projectId: project.id,
      name: newName.trim() || `Section ${groups.length + 1}`,
      memberIds: selectedMembers,
      at: now()
    });
  };

  const rename = (group: GroupObject) => {
    const name = draft.trim();
    if (!name) return;
    dispatchCommand({ type: 'group.rename', projectId: project.id, groupId: group.id, name, at: now() });
    setEditing(null);
  };

  return (
    <div className="group-panel">
      <h3>Groups</h3>
      {groups.length === 0 && (
        <div style={{ color: 'var(--muted)' }}>
          No groups yet. Select the wire paths of one section and group them — the section becomes the unit of the cut list.
        </div>
      )}

      {groups.map((group) => {
        const members = groupMemberRefs(project, group);
        const isSelected = selectedIds.includes(group.id);
        return (
          <div className="group-row" key={group.id} data-testid="group-item" data-group-id={group.id}>
            <div className="group-body">
              {editing === group.id ? (
                <span className="group-edit">
                  <input
                    aria-label={`Rename ${group.name}`}
                    value={draft}
                    autoFocus
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') rename(group);
                      if (e.key === 'Escape') setEditing(null);
                    }}
                  />
                  <button title="Save the name" onClick={() => rename(group)}>✓</button>
                </span>
              ) : (
                <button
                  className="group-name"
                  data-testid="group-select"
                  style={{ borderColor: isSelected ? '#ffd166' : undefined }}
                  title={`${group.name} — ${members.length} member(s)`}
                  onClick={() => setSelection([group.id])}
                >
                  {group.name}
                </button>
              )}
              <div className="group-detail">
                {members.length === 0
                  ? 'empty'
                  : members.map((member) => describeGroupMember(project, member.id)).join(', ')}
              </div>
            </div>
            <div className="group-actions">
              <button
                title={group.locked ? 'Unlock the group' : 'Lock the group'}
                data-testid="group-lock"
                onClick={() =>
                  dispatchCommand({
                    type: 'group.setLocked',
                    projectId: project.id,
                    groupId: group.id,
                    locked: !group.locked,
                    at: now()
                  })
                }
              >
                {group.locked ? 'Unlock' : 'Lock'}
              </button>
              <button
                title={group.visible === false ? 'Show the group' : 'Hide the group'}
                data-testid="group-hide"
                onClick={() =>
                  dispatchCommand({
                    type: 'group.setVisible',
                    projectId: project.id,
                    groupId: group.id,
                    visible: group.visible === false,
                    at: now()
                  })
                }
              >
                {group.visible === false ? 'Show' : 'Hide'}
              </button>
              <button
                title="Rename the group"
                data-testid="group-rename"
                onClick={() => {
                  setEditing(group.id);
                  setDraft(group.name);
                }}
              >
                Rename
              </button>
              <button
                title="Add the current selection to this group"
                disabled={!selectedMembers.some((id) => !members.some((member) => member.id === id))}
                onClick={() => dispatchCommand({ type: 'group.addMembers', projectId: project.id, groupId: group.id, memberIds: selectedMembers.filter((id) => !members.some((member) => member.id === id)), at: now() })}
              >
                Add selected
              </button>
              <button
                title="Remove the current selection from this group"
                disabled={!selectedMembers.some((id) => members.some((member) => member.id === id))}
                onClick={() => dispatchCommand({ type: 'group.removeMembers', projectId: project.id, groupId: group.id, memberIds: selectedMembers.filter((id) => members.some((member) => member.id === id)), at: now() })}
              >
                Remove selected
              </button>
              <button
                title="Remove the group — the members stay in the document"
                data-testid="group-delete"
                onClick={() =>
                  dispatchCommand({ type: 'group.delete', projectId: project.id, groupId: group.id, at: now() })
                }
              >
                ✕
              </button>
            </div>
          </div>
        );
      })}

      <div className="group-create-form">
        <input aria-label="New group name" value={newName} onChange={(event) => setNewName(event.target.value)} />
        <button
          className="group-create"
          data-testid="group-create"
          disabled={selectedMembers.length === 0 || !newName.trim()}
          title="Group the current selection"
          onClick={createGroup}
        >
          Group selection ({selectedMembers.length})
        </button>
      </div>
    </div>
  );
}
