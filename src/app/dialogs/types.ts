import type { ProductKind } from '../../products/generators';
import type { ComponentObject, ComponentSpec } from '../../domain/components';
import type { LibraryEntry, LibraryEntryKind } from '../../domain/library';
import type { ShapeKind } from '../../geometry/shapes';

export type GeometryDialogKind = 'line' | 'circle' | 'arc' | 'cubic' | ShapeKind;
export type ComponentDialogKind = ComponentSpec['kind'];
export type DialogValues = Record<string, string | number | boolean | undefined>;

export type DialogRequest =
  | { kind: 'new-project'; values?: DialogValues }
  | { kind: 'project-settings' }
  | { kind: 'sketch'; sketchId?: string; values?: DialogValues }
  | { kind: 'mirror-sketch'; values?: DialogValues }
  | { kind: 'strand'; selection?: boolean; values?: DialogValues }
  | { kind: 'geometry'; geometry: GeometryDialogKind; values?: DialogValues }
  | { kind: 'product'; product: ProductKind; values?: DialogValues }
  | { kind: 'component'; component: ComponentDialogKind; values?: DialogValues }
  | { kind: 'jig'; values?: DialogValues }
  | { kind: 'weave'; values?: DialogValues }
  | { kind: 'weave-convert'; selection?: boolean; values?: DialogValues }
  | { kind: 'library-insert'; entry: LibraryEntry; values?: DialogValues }
  | { kind: 'library-custom'; entryKind?: LibraryEntryKind; values?: DialogValues }
  | { kind: 'parameters' };

export type ComponentObjectOf<Kind extends ComponentDialogKind> = Extract<ComponentObject, { type: Kind }>;
