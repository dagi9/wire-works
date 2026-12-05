import { createId, type ObjectId } from './ids';
import type { ProjectRecords } from './objects';
import type { RelationStore } from './relations';
import type { LibraryStore } from './library';
import { DEFAULT_TOLERANCES, validateTolerances, type Tolerances } from './tolerance';

export const PROJECT_SCHEMA = 'wireworks.project/0.1';

export interface ProjectUnits {
  length: 'mm';
  angle: 'degree';
}

export interface Parameter {
  id: ObjectId;
  name: string;
  expression: string;
  value?: number;
}

export interface Project {
  schema: typeof PROJECT_SCHEMA;
  id: ObjectId;
  name: string;
  createdAt: string;
  modifiedAt: string;
  units: ProjectUnits;
  tolerances: Tolerances;
  parameters: Record<ObjectId, Parameter>;
  /** E23: the design intent — derived geometry and live parameter bindings. */
  relations: RelationStore;
  /** E26: the library of the project — the parts the maker saved from their own work. */
  library: LibraryStore;
  objectIds: ObjectId[];
  featureIds: ObjectId[];
  exportIds: ObjectId[];
  materials: ProjectRecords['materials'];
  calibrations: ProjectRecords['calibrations'];
  objects: ProjectRecords['objects'];
  features: ProjectRecords['features'];
  jigs: ProjectRecords['jigs'];
  exports: ProjectRecords['exports'];
  fixtures: ProjectRecords['fixtures'];
  measurements: ProjectRecords['measurements'];
  specimens: ProjectRecords['specimens'];
  testResults: ProjectRecords['testResults'];
}

export function createProject(name = 'Untitled project', now = new Date().toISOString()): Project {
  const project: Project = {
    schema: PROJECT_SCHEMA,
    id: createId('prj'),
    name,
    createdAt: now,
    modifiedAt: now,
    units: { length: 'mm', angle: 'degree' },
    tolerances: { ...DEFAULT_TOLERANCES },
    parameters: {},
    relations: {},
    library: {},
    objectIds: [],
    featureIds: [],
    exportIds: [],
    materials: {},
    calibrations: {},
    objects: {},
    features: {},
    jigs: {},
    exports: {},
    fixtures: {},
    measurements: {},
    specimens: {},
    testResults: {}
  };
  validateTolerances(project.tolerances);
  return project;
}

export function validateProject(value: unknown): asserts value is Project {
  if (typeof value !== 'object' || value === null) throw new Error('Project must be an object');
  const project = value as Partial<Project>;
  if (project.schema !== PROJECT_SCHEMA) {
    throw new Error(`Unsupported project schema: ${String(project.schema)}`);
  }
  if (typeof project.id !== 'string' || typeof project.name !== 'string') {
    throw new Error('Project id and name are required');
  }
  if (project.units?.length !== 'mm' || project.units?.angle !== 'degree') {
    throw new Error('Only mm/degree projects are supported');
  }
  if (!project.tolerances) throw new Error('Project tolerances are required');
  validateTolerances(project.tolerances);
  const recordFields = ['parameters', 'relations', 'library', 'materials', 'calibrations', 'objects', 'features', 'jigs', 'exports', 'fixtures', 'measurements', 'specimens', 'testResults'] as const;
  for (const field of recordFields) {
    const value = project[field];
    if (value !== undefined && (typeof value !== 'object' || value === null || Array.isArray(value))) {
      throw new Error(`Project ${field} must be a record keyed by object id`);
    }
  }
  for (const field of ['objectIds', 'featureIds', 'exportIds'] as const) {
    if (project[field] !== undefined && !Array.isArray(project[field])) {
      throw new Error(`Project ${field} must be an array`);
    }
  }
}
