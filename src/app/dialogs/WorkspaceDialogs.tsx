import React from 'react';
import type { DialogRequest } from './types';
import { NewProjectDialog, ParametersDialog, ProjectSettingsDialog, MirrorSketchDialog, SketchDialog, StrandDialog, WeaveConvertDialog } from './ProjectDialogs';
import { GeometryDialog } from './GeometryDialog';
import { ProductDialog } from './ProductDialog';
import { ComponentDialog } from './ComponentDialog';
import { JigDialog } from './JigDialog';
import { WeaveDialog } from './WeaveDialog';
import { CustomLibraryDialog, LibraryInsertDialog } from './LibraryDialogs';
import { insertionPosition } from '../LibraryPanel';
import { useAppStore } from '../store';

export function WorkspaceDialogs({ request, onClose }: { request: DialogRequest; onClose: () => void }) {
  const project = useAppStore((state) => state.doc.project);
  switch (request.kind) {
    case 'new-project': return <NewProjectDialog onClose={onClose} values={request.values} />;
    case 'project-settings': return <ProjectSettingsDialog onClose={onClose} />;
    case 'parameters': return <ParametersDialog onClose={onClose} />;
    case 'sketch': return <SketchDialog onClose={onClose} request={request} />;
    case 'mirror-sketch': return <MirrorSketchDialog onClose={onClose} values={request.values} />;
    case 'strand': return <StrandDialog onClose={onClose} selection={request.selection} values={request.values} />;
    case 'geometry': return <GeometryDialog onClose={onClose} request={request} />;
    case 'product': return <ProductDialog onClose={onClose} request={request} />;
    case 'component': return <ComponentDialog onClose={onClose} request={request} />;
    case 'jig': return <JigDialog onClose={onClose} values={request.values} />;
    case 'weave': return <WeaveDialog onClose={onClose} request={request} />;
    case 'weave-convert': return <WeaveConvertDialog onClose={onClose} selection={request.selection} values={request.values} />;
    case 'library-insert': {
      if (request.entry.recipeId) return <LibraryInsertDialog onClose={onClose} request={request} />;
      const component = request.entry.componentKind;
      if (!component) return <CustomLibraryDialog onClose={onClose} request={{ kind: 'library-custom', entryKind: request.entry.kind }} />;
      const position = insertionPosition(project);
      return <ComponentDialog onClose={onClose} request={{ kind: 'component', component, values: { ...request.entry.params, name: request.entry.name, x: position.x, y: position.y, ...request.values } }} />;
    }
    case 'library-custom': return <CustomLibraryDialog onClose={onClose} request={request} />;
  }
}
