import type { ExportManifest } from '../domain/objects';
import type { ObjectId } from '../domain/ids';
import type { Project } from '../domain/project';

export const SOFTWARE_VERSION = '0.1.0';

/** Deterministic FNV-1a hash over authoritative object data, not meshes. */
export function geometryHash(project: Project): string {
  const objectIds = [...project.objectIds].sort();
  const payload = objectIds.map((id) => project.objects[id]);
  const json = JSON.stringify(payload);
  let hash = 0x811c9dc5;
  for (let i = 0; i < json.length; i++) {
    hash ^= json.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `fnv1a32_${hash.toString(16).padStart(8, '0')}`;
}

export function createExportManifest(
  kind: ExportManifest['kind'],
  fileName: string,
  project: Project,
  extra?: Partial<ExportManifest>
): Omit<ExportManifest, 'id'> {
  return {
    kind,
    fileName,
    createdAt: project.modifiedAt,
    units: { ...project.units },
    tolerances: { ...project.tolerances },
    softwareVersion: SOFTWARE_VERSION,
    schema: project.schema,
    geometryHash: geometryHash(project),
    materialBatchIds: Object.keys(project.materials),
    ...extra
  };
}

export function manifestId(project: Project, seq: number): ObjectId {
  return `exp_${project.id}_${seq}`;
}
