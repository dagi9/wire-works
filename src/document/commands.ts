import type { ObjectId } from '../domain/ids';
import { mirrorSegmentX, type CurveSegment } from '../geometry/curves';
import { arcToCubics, CURVE_SPLIT_POSITION_ERROR, isValidCurveSplitPosition, splitAtMany, splitSegment } from '../geometry/curveEdit';
import { shapePieces, type ShapeKind, type ShapeParams } from '../geometry/shapes';
import type { ImportedCurve } from '../app/svgImport';
import { det as affineDet, isSimilarity, rotateAbout, transformSegment, translate, translateSegment, type Affine } from '../geometry/affine';
import { curveIntersections } from '../geometry/intersect';
import { filletLines } from '../geometry/fillet';
import { DEFAULT_JIG_OPTIONS, generateJigFromSketch, DEFAULT_JIG_V2_OPTIONS, generateJigV2, type JigV2Options } from '../jig/jigGenerator';
import { generateProductSpec, type ProductKind } from '../products/generators';
import {
  applyOverridePatch,
  buildRecipe,
  cellKey,
  emptyOverrides,
  strandKeyMap,
  techniqueDefaults,
  type WeaveOverrides,
  type WeaveOverridePatch,
  type WeaveRecipe,
  type WeaveRecipeParams,
  type WeaveSource,
  type WeaveStrandRecord
} from '../features/weave/engine/recipe';
import { findPattern, type PatternId } from '../features/weave/engine/patterns/library';
import type { ShapeOutline } from '../features/weave/engine/geometry/outline';
import type { WeavePlacement } from '../features/weave/engine/geometry/placement';
import { predictWeaveMeasurement, weaveMeasurementDef, type WeaveMeasurementKind } from '../features/weave/engine/measurements';
import { CORD_DEFAULTS, SHAPE_DEFAULTS, WHIP_DEFAULTS, type ShapeWeaveMode, type WeaveTechnique } from '../features/weave/engine/techniques';
import { canonicalizeOutlineCurves, circleOutline, outlineFromCurves, outlineFromSketch, pathFromShapeSegments } from '../app/shapeOutline';
import { applySketchWarps } from '../geometry/sketchWarp';
import { arcEnd as pathArcEnd, arcStart as pathArcStart, pathSample, type Path3D } from '../features/weave/engine/geometry/path3d';
import type { WeaveDraft } from '../features/weave/engine/draft/types';
import type { CellState } from '../features/weave/engine/matrix/types';
import { resolveWeaveProvider } from '../features/weave/registry';
import { buildShapeWeave } from '../features/weave/engine/shapeWeaveFactory';
import { hasAcceptedResultForBatch, type CalibrationFixture, type CalibrationMeasurement, type PhysicalTestResult, type PhysicalTestSpecimen } from '../domain/validation';
import type { FeatureReleaseLabel } from '../domain/confidence';
import type { CalibrationSet, WireBatch } from '../domain/material';
import { validateWireBatch } from '../domain/material';
import type { EmbeddedWeaveSketch, ExportManifest, Feature, GroupObject, JigBoard, SketchObject, StrandObject, UnderlayRecord, WeaveMetrics, WeaveObject } from '../domain/objects';
import type { SketchWarpOperation } from '../geometry/sketchWarp';
import { validateUnderlay } from '../domain/objects';
import {
  isComponentObject,
  validateComponent,
  type BeadObject,
  type ComponentObject,
  type ComponentOutlineCurve,
  type ComponentSpec,
  type ComponentUpdate,
  type FindingObject,
  type ResinObject,
  type StoneObject
} from '../domain/components';
import type { Parameter, Project } from '../domain/project';
import { validateTolerances, type Tolerances } from '../domain/tolerance';
import {
  groupMemberRefs,
  groupsWithoutMember,
  isGroupObject,
  validateGroup,
  type GroupPasteMember
} from '../domain/groups';
import {
  normalizeRelation,
  recomputeRelations,
  relationEntityKey,
  relationFromSpec,
  relationsWithoutEntity,
  validateRelation,
  wouldCreateCycle,
  type Relation,
  type RelationSpec
} from '../domain/relations';
import { evaluateParameters } from '../math/expressions';
import {
  recipeParams,
  validateLibraryEntry,
  type LibraryEntry,
  type LibraryEntryKind
} from '../domain/library';
import { buildRecipe as buildTechnique, recipeById } from '../domain/recipes';
import { outlineFromPoints, pointsFromSegment } from '../app/trace/contour';

export type ToleranceKey = keyof Tolerances;

export interface RelationChanges {
  clearanceMm?: number;
  wireDiameterMm?: number;
  cornerRadiusMm?: number;
  distanceMm?: number;
  axis?: 'x' | 'y';
  origin?: { x: number; y: number };
  enabled?: boolean;
}

export type Command =
  | { type: 'project.setName'; projectId: ObjectId; name: string; at: string }
  | { type: 'project.setTolerances'; projectId: ObjectId; tolerances: Tolerances; at: string }
  | {
      type: 'project.updateSettings';
      projectId: ObjectId;
      name: string;
      tolerances: Tolerances;
      at: string;
    }
  | { type: 'project.setTolerance'; projectId: ObjectId; key: ToleranceKey; value: number; at: string }
  | {
      type: 'parameter.add';
      projectId: ObjectId;
      parameterId?: ObjectId;
      name: string;
      expression: string;
      at: string;
    }
  | {
      /** E23: change the expression of an existing parameter; the geometry follows. */
      type: 'parameter.set';
      projectId: ObjectId;
      parameterId?: ObjectId;
      /** Parameter name, when the id is not known. */
      name?: string;
      expression: string;
      at: string;
    }
  | {
      /** E23: remove a parameter; bound fields keep their last value. */
      type: 'parameter.remove';
      projectId: ObjectId;
      parameterId?: ObjectId;
      name?: string;
      at: string;
    }
  | {
      /** E23: derive one entity from another (wrap, tangent, concentric, mirror, offset, length). */
      type: 'relation.add';
      projectId: ObjectId;
      relationId?: ObjectId;
      relation: RelationSpec;
      at: string;
    }
  | {
      type: 'relation.remove';
      projectId: ObjectId;
      relationId: ObjectId;
      at: string;
    }
  | {
      type: 'relation.update';
      projectId: ObjectId;
      relationId: ObjectId;
      changes: RelationChanges;
      at: string;
    }
  | {
      type: 'sketch.add';
      projectId: ObjectId;
      sketchId?: ObjectId;
      featureId?: ObjectId;
      name: string;
      at: string;
    }
  | {
      type: 'sketch.rename';
      projectId: ObjectId;
      sketchId: ObjectId;
      name: string;
      at: string;
    }
  | {
      /** E27: places (or removes) the reference image under a sketch. */
      type: 'sketch.setUnderlay';
      projectId: ObjectId;
      sketchId: ObjectId;
      /** `null` takes the underlay away again. */
      underlay: UnderlayRecord | null;
      at: string;
    }
  | {
      /**
       * E27: a freehand gesture that becomes a chain of editable Bézier curves.
       * One command, one undo step — the whole stroke at once.
       */
      type: 'stroke.add';
      projectId: ObjectId;
      sketchId: ObjectId;
      curves: { kind: 'line' | 'arc' | 'cubic'; segment: CurveSegment }[];
      idSeed?: string;
      at: string;
    }
  | {
      type: 'curve.add';
      projectId: ObjectId;
      sketchId: ObjectId;
      curveId?: ObjectId;
      kind: 'line' | 'arc' | 'cubic';
      closed?: boolean;
      segment: CurveSegment;
      at: string;
    }
  | {
      type: 'curve.setSegments';
      projectId: ObjectId;
      sketchId: ObjectId;
      segments: { curveId: ObjectId; segment: CurveSegment }[];
      at: string;
    }
  | {
      type: 'curve.split';
      projectId: ObjectId;
      sketchId: ObjectId;
      curveId: ObjectId;
      t: number;
      newCurveId?: ObjectId;
      at: string;
    }
  | {
      type: 'curve.remove';
      projectId: ObjectId;
      sketchId: ObjectId;
      curveId: ObjectId;
      at: string;
    }
  | {
      type: 'curve.setWireDiameter';
      projectId: ObjectId;
      sketchId: ObjectId;
      curveId: ObjectId;
      /** Undefined clears the override and inherits the project wire parameter. */
      diameterMm?: number;
      at: string;
    }
  | {
      type: 'curve.transform';
      projectId: ObjectId;
      sketchId: ObjectId;
      curveIds: ObjectId[];
      /** Column-major 2x3 affine matrix [a, b, c, d, tx, ty]. */
      matrix: [number, number, number, number, number, number];
      idSeed?: string;
      at: string;
    }
  | {
      type: 'curve.array';
      projectId: ObjectId;
      sketchId: ObjectId;
      curveIds: ObjectId[];
      mode: 'linear' | 'radial';
      count: number;
      dx: number;
      dy: number;
      centerX: number;
      centerY: number;
      angleStepDeg: number;
      idSeed?: string;
      at: string;
    }
  | {
      type: 'curve.offset';
      projectId: ObjectId;
      sketchId: ObjectId;
      curveId: ObjectId;
      offsetId?: ObjectId;
      distanceMm: number;
      at: string;
    }
  | {
      type: 'curve.fillet';
      projectId: ObjectId;
      sketchId: ObjectId;
      curveIds: [ObjectId, ObjectId];
      radiusMm: number;
      idSeed?: string;
      at: string;
    }
  | {
      type: 'curve.splitAtIntersections';
      projectId: ObjectId;
      sketchId: ObjectId;
      curveIds: [ObjectId, ObjectId];
      idSeed?: string;
      at: string;
    }
  | {
      type: 'shape.add';
      projectId: ObjectId;
      sketchId: ObjectId;
      shape: ShapeKind;
      params: ShapeParams;
      idSeed?: string;
      at: string;
    }
  | {
      /** Imports parsed SVG geometry as one new sketch (one atomic command, one undo step). */
      type: 'svg.import';
      projectId: ObjectId;
      sketchId?: ObjectId;
      featureId?: ObjectId;
      name: string;
      curves: ImportedCurve[];
      idSeed?: string;
      at: string;
    }
  | {
      type: 'curves.paste';
      projectId: ObjectId;
      sketchId: ObjectId;
      curves: ImportedCurve[];
      /** Translation applied to every copied curve. */
      offsetX: number;
      offsetY: number;
      idSeed?: string;
      at: string;
    }
  | {
      type: 'curve.setVisible';
      projectId: ObjectId;
      sketchId: ObjectId;
      curveId: ObjectId;
      visible: boolean;
      at: string;
    }
  | {
      type: 'material.batch.add';
      projectId: ObjectId;
      batchId?: ObjectId;
      batch: Omit<WireBatch, 'id'>;
      at: string;
    }
  | {
      type: 'calibration.add';
      projectId: ObjectId;
      calibrationId?: ObjectId;
      calibration: Omit<CalibrationSet, 'id'>;
      at: string;
    }
  | {
      type: 'export.add';
      projectId: ObjectId;
      exportId?: ObjectId;
      manifest: Omit<ExportManifest, 'id'>;
      at: string;
    }
  | {
      type: 'strand.add';
      projectId: ObjectId;
      strandId?: ObjectId;
      featureId?: ObjectId;
      sketchId: ObjectId;
      name?: string;
      materialBatchId?: ObjectId;
      at: string;
    }
  | {
      type: 'strand.fromSelection';
      projectId: ObjectId;
      sketchId?: ObjectId;
      sketchFeatureId?: ObjectId;
      strandId?: ObjectId;
      strandFeatureId?: ObjectId;
      name?: string;
      curves: { curveId?: ObjectId; kind: 'line' | 'arc' | 'cubic'; closed?: boolean; segment: CurveSegment }[];
      at: string;
    }
  | {
      type: 'sketch.mirrorX';
      projectId: ObjectId;
      sourceSketchId: ObjectId;
      targetSketchId?: ObjectId;
      featureId?: ObjectId;
      name?: string;
      at: string;
    }
  | {
      type: 'jig.generate';
      projectId: ObjectId;
      jigId?: ObjectId;
      featureId?: ObjectId;
      sketchId: ObjectId;
      name?: string;
      marginMm?: number;
      pegSpacingMm?: number;
      /** E25: 'v1' (the sampled generator) or 'v2' (the smart jig). */
      mode?: 'v1' | 'v2';
      /** E25: the wire diameter of the v2 jig (mm). */
      wireDiameterMm?: number;
      /** E25: the minimum bend radius of the wire in its temper (mm). */
      minBendRadiusMm?: number;
      /** E25: the material of the board. */
      boardMaterial?: 'MDF' | 'steel' | 'printed';
      at: string;
    }
  | {
      type: 'product.generate';
      projectId: ObjectId;
      kind: ProductKind;
      name?: string;
      params: Record<string, number>;
      materialBatchId?: ObjectId;
      jig?: boolean;
      sketchId?: ObjectId;
      strandId?: ObjectId;
      sketchFeatureId?: ObjectId;
      strandFeatureId?: ObjectId;
      jigId?: ObjectId;
      jigFeatureId?: ObjectId;
      at: string;
    }
  | {
      type: 'weave.generate';
      projectId: ObjectId;
      weaveId?: ObjectId;
      featureId?: ObjectId;
      name?: string;
      widthMm: number;
      heightMm: number;
      warpCount: number;
      weftCount: number;
      wireDiameterMm: number;
      pattern: PatternId;
      /** Version 2 of the weave engine. Absent keeps the legacy behaviour. */
      version?: 2;
      /** Diameter of the base (foundation) wire. Defaults to `wireDiameterMm`. */
      baseWireMm?: number;
      /** Diameter of the weaving wire. Defaults to `wireDiameterMm`. */
      weaveWireMm?: number;
      /** Target minimum bend radius as a multiple of the weaving wire diameter. */
      bendFactor?: number;
      /** Extra clearance between touching wires, mm. */
      clearanceMm?: number;
      /** Free tail left at each end of the weaving wire, mm. */
      tailMm?: number;
      /** Let the base wires bow apart where the weaving wire dives between them. */
      allowBow?: boolean;
      /** Radius of the cylinder the panel is wrapped around. */
      cylinderRadiusMm?: number;
      /** An explicit weaving draft, in weaving-draft notation. */
      draft?: WeaveDraft;
      /** Seed of the random pattern generator. */
      seed?: number;
      /** Which technique to build: a woven panel, a twisted cord or a whip-stitch. */
      technique?: WeaveTechnique;
      /** Twisted cord: number of strands in the lay. */
      strandCount?: number;
      /** Twisted cord: diameter of one strand. */
      strandWireMm?: number;
      /** Twisted cord and whip-stitch: diameter of the core the wire is laid around. */
      coreWireMm?: number;
      /** Twisted cord: axial length of one full turn of the lay. */
      layLengthMm?: number;
      /** Twisted cord and whip-stitch: length of the piece along its axis. */
      lengthMm?: number;
      /** Twisted cord: +1 for a right-hand lay, -1 for a left-hand lay. */
      layDirection?: 1 | -1;
      /** Whip-stitch: diameter of the whipping wire. */
      whipWireMm?: number;
      /** Whip-stitch: axial distance between two coils. */
      pitchMm?: number;
      /** Whip-stitch: number of coils. */
      turns?: number;
      /** Whip-stitch: length of the core beyond the whipped section. */
      coreTailMm?: number;
      /** Shape weave: the sketch the outline is taken from. */
      sketchId?: ObjectId;
      /** Shape weave: the curves of the sketch the outline is made of. */
      curveIds?: string[];
      /** Shape weave: the outline itself, when it is given directly. */
      outline?: ShapeOutline;
      /** Shape weave: how the weaving wire crosses the base wires. */
      shapeMode?: ShapeWeaveMode;
      /** Shape weave: distance between two neighbouring base wires, across the stack. */
      stackPitchMm?: number;
      /** Shape weave: distance between two neighbouring base wires, outwards from the outline. */
      nestStepMm?: number;
      /** Shape weave: follow the sketch when the outline is rebuilt. */
      followSketch?: boolean;
      layout?: 'fill' | 'outline';
      at: string;
    }
  | {
      /** Converts one closed selection into a woven smart object with an embedded master sketch. */
      type: 'weave.convert';
      projectId: ObjectId;
      sourceSketchId: ObjectId;
      curveIds: ObjectId[];
      weaveId?: ObjectId;
      featureId?: ObjectId;
      sketchId?: ObjectId;
      name?: string;
      warpCount: number;
      weftCount: number;
      wireDiameterMm: number;
      pattern: PatternId;
      baseWireMm?: number;
      weaveWireMm?: number;
      bendFactor?: number;
      clearanceMm?: number;
      tailMm?: number;
      shapeMode?: ShapeWeaveMode;
      stackPitchMm?: number;
      nestStepMm?: number;
      layout?: 'fill' | 'outline';
      at: string;
    }
  | {
      /** Replaces the non-destructive warp stack of the master or one base-wire sketch. */
      type: 'weave.setSketchWarp';
      projectId: ObjectId;
      weaveId: ObjectId;
      /** Undefined targets the master; otherwise the stable base recipe key. */
      baseKey?: string;
      warp: SketchWarpOperation[];
      at: string;
    }
  | {
      /** Captures one current base wire as an independent editable sketch. */
      type: 'weave.createBaseSketch';
      projectId: ObjectId;
      weaveId: ObjectId;
      baseKey: string;
      sketchId?: ObjectId;
      at: string;
    }
  | {
      /** Returns one base wire to the master outline. */
      type: 'weave.resetBaseSketch';
      projectId: ObjectId;
      weaveId: ObjectId;
      baseKey: string;
      at: string;
    }
  | {
      /** Changes a parameter of a weave recipe and re-solves it. */
      type: 'weave.setParam';
      projectId: ObjectId;
      weaveId: ObjectId;
      changes: Partial<WeaveRecipeParams>;
      /** Replaces the pattern source (library pattern, draft or random seed). */
      source?: WeaveSource;
      at: string;
    }
  | {
      /** Applies a hand-made change on top of the recipe. */
      type: 'weave.setOverride';
      projectId: ObjectId;
      weaveId: ObjectId;
      patch: WeaveOverridePatch;
      at: string;
    }
  | {
      /** Re-solves a weave from its recipe and overrides. */
      type: 'weave.resolve';
      projectId: ObjectId;
      weaveId: ObjectId;
      /** Drops the hand-made edits and goes back to the parametric recipe. */
      clearOverrides?: boolean;
      at: string;
    }
  | {
      /** Sets (or clears) the wire batch the panel is cut from. */
      type: 'weave.setMaterialBatch';
      projectId: ObjectId;
      weaveId: ObjectId;
      /** The batch id; omit it to clear the link. */
      materialBatchId?: ObjectId;
      at: string;
    }
  | {
      /**
       * Moves and turns the weave as one object in the parent scene — its
       * "smart object" placement.
       */
      type: 'weave.setPlacement';
      projectId: ObjectId;
      weaveId: ObjectId;
      /** The new position of the centre of the weave, in mm. Omitted axes stay. */
      positionMm?: { x?: number; y?: number; z?: number };
      /** The new rotation of the weave around its centre, in degrees. */
      rotationDeg?: { x?: number; y?: number; z?: number };
      /** Drops the placement and puts the weave back where it was solved. */
      reset?: boolean;
      at: string;
    }
  | {
      /** Removes a weave and its feature. */
      type: 'weave.remove';
      projectId: ObjectId;
      weaveId: ObjectId;
      at: string;
    }
  | { type: 'fixture.add'; projectId: ObjectId; fixtureId?: ObjectId; fixture: Omit<CalibrationFixture, 'id'>; at: string }
  | {
      type: 'calibration.measurement.add';
      projectId: ObjectId;
      measurementId?: ObjectId;
      measurement: Omit<CalibrationMeasurement, 'id'>;
      at: string;
    }
  | {
      type: 'calibration.measurement.setValidity';
      projectId: ObjectId;
      measurementId: ObjectId;
      valid: boolean;
      rejectionReason?: string;
      at: string;
    }
  | {
      type: 'physicalTest.specimen.add';
      projectId: ObjectId;
      specimenId?: ObjectId;
      specimen: Omit<PhysicalTestSpecimen, 'id'>;
      at: string;
    }
  | {
      type: 'physicalTest.result.record';
      projectId: ObjectId;
      resultId?: ObjectId;
      specimenId: ObjectId;
      measuredValue: number;
      unit: string;
      /** The bench decision; without it a result inside tolerance is accepted. */
      accepted?: boolean;
      reason?: string;
      at: string;
    }
  | {
      type: 'feature.setReleaseLabel';
      projectId: ObjectId;
      featureId: ObjectId;
      label: FeatureReleaseLabel;
      at: string;
    }
  | {
      /** Creates a stone, bead, resin region or finding in the document. */
      type: 'component.add';
      projectId: ObjectId;
      componentId?: ObjectId;
      featureId?: ObjectId;
      spec: ComponentSpec;
      at: string;
    }
  | {
      /** Applies a partial, kind-checked change to an existing component. */
      type: 'component.update';
      projectId: ObjectId;
      componentId: ObjectId;
      changes: ComponentUpdate;
      at: string;
    }
  | {
      type: 'component.remove';
      projectId: ObjectId;
      componentId: ObjectId;
      at: string;
    }
  | {
      /** Replaces the traced silhouette of a component with a closed outline loop. */
      type: 'component.setOutline';
      projectId: ObjectId;
      componentId: ObjectId;
      outlineId?: ObjectId;
      curves: ComponentOutlineCurve[];
      at: string;
    }
  | {
      /**
       * E27: traces a silhouette into the outline of a component.
       *
       * The source is either a drawn curve or a list of contour points (the
       * points a bitmap silhouette was reduced to). The reducer does the
       * tracing, so the same command always produces the same outline.
       */
      type: 'component.trace';
      projectId: ObjectId;
      componentId: ObjectId;
      /** The sketch the traced curve lives in; the active sketch by default. */
      sketchId?: ObjectId;
      source:
        | { kind: 'curve'; curveId: ObjectId }
        | { kind: 'points'; points: { x: number; y: number }[] };
      /** The noise threshold (mm). */
      thresholdMm?: number;
      /** The Douglas–Peucker tolerance (mm). */
      toleranceMm?: number;
      at: string;
    }
  | {
      /** E24: creates a group — a named wire section. */
      type: 'group.add';
      projectId: ObjectId;
      groupId?: ObjectId;
      featureId?: ObjectId;
      name: string;
      /** The members can be added in the same command — one undo step. */
      memberIds?: ObjectId[];
      at: string;
    }
  | {
      /** E24: adds members to a group (atomic — one undo step). */
      type: 'group.addMembers';
      projectId: ObjectId;
      groupId: ObjectId;
      memberIds: ObjectId[];
      at: string;
    }
  | {
      /** E24: removes members from a group (atomic — one undo step). */
      type: 'group.removeMembers';
      projectId: ObjectId;
      groupId: ObjectId;
      memberIds: ObjectId[];
      at: string;
    }
  | {
      type: 'group.rename';
      projectId: ObjectId;
      groupId: ObjectId;
      name: string;
      at: string;
    }
  | {
      /** A hidden group stays in the document but is not rendered or picked. */
      type: 'group.setVisible';
      projectId: ObjectId;
      groupId: ObjectId;
      visible: boolean;
      at: string;
    }
  | {
      /** A locked group cannot be selected or edited, but stays visible. */
      type: 'group.setLocked';
      projectId: ObjectId;
      groupId: ObjectId;
      locked: boolean;
      at: string;
    }
  | {
      /** E24: removes the group; its members stay in the document. */
      type: 'group.delete';
      projectId: ObjectId;
      groupId: ObjectId;
      at: string;
    }
  | {
      /** E24: moves every member of a group as one unit — one command, one undo step. */
      type: 'group.transform';
      projectId: ObjectId;
      groupId: ObjectId;
      /** Column-major 2x3 affine matrix [a, b, c, d, tx, ty]. */
      matrix: [number, number, number, number, number, number];
      idSeed?: string;
      at: string;
    }
  | {
      /** E24: pastes a whole group (its curves, its components and its name) in one command. */
      type: 'group.paste';
      projectId: ObjectId;
      groupId?: ObjectId;
      featureId?: ObjectId;
      sketchId: ObjectId;
      name: string;
      members: GroupPasteMember[];
      offsetX: number;
      offsetY: number;
      idSeed?: string;
      at: string;
    }
  | {
      /** E26: saves a part of the maker's own work as a library entry. */
      type: 'library.add';
      projectId: ObjectId;
      libraryId?: ObjectId;
      kind: LibraryEntryKind;
      name: string;
      tags?: string[];
      /** The numbers of the entry — a parametric entry, not frozen geometry. */
      params: Record<string, number | string>;
      /** The component kind the entry describes (component entries only). */
      componentKind?: 'stone' | 'bead' | 'finding';
      /** The recipe the entry points at (recipe and technique entries only). */
      recipeId?: ObjectId;
      description?: string;
      at: string;
    }
  | {
      /** E26: removes an entry from the library of the project. */
      type: 'library.remove';
      projectId: ObjectId;
      libraryId: ObjectId;
      at: string;
    }
  | {
      /** E26: inserts a technique — real components, real wire paths, real relations. */
      type: 'recipe.insert';
      projectId: ObjectId;
      recipeId: ObjectId;
      /** The sketch the wire paths go into; a new sketch is made when it is missing. */
      sketchId?: ObjectId;
      /** The numbers of the technique; the defaults of the recipe are used for the rest. */
      params?: Record<string, number>;
      /** Where the technique is placed (mm). */
      position?: { x: number; y: number };
      groupId?: ObjectId;
      featureId?: ObjectId;
      sketchFeatureId?: ObjectId;
      idSeed?: string;
      at: string;
    };

export interface CommandEnvelope {
  seq: number;
  command: Command;
}

/**
 * Fill in deterministic ids for create commands so the serialized command log
 * is self-contained and replays to exactly the same project state.
 */
export function normalizeCommand(project: Project, seq: number, command: Command): Command {
  const suffix = `${project.id}_${seq}`;
  switch (command.type) {
    case 'parameter.add':
      return { ...command, parameterId: command.parameterId ?? `par_${suffix}` };
    case 'relation.add':
      return { ...command, relationId: command.relationId ?? `rel_${suffix}` };
    case 'sketch.add':
      return {
        ...command,
        sketchId: command.sketchId ?? `sk_${suffix}`,
        featureId: command.featureId ?? `feat_${suffix}`
      };
    case 'curve.add':
      return { ...command, curveId: command.curveId ?? `crv_${suffix}` };
    case 'stroke.add':
      return { ...command, idSeed: command.idSeed ?? `stroke_${suffix}` };
    case 'curve.split':
      return { ...command, newCurveId: command.newCurveId ?? `crv_${suffix}` };
    case 'curve.offset':
      return { ...command, offsetId: command.offsetId ?? `crv_${suffix}` };
    case 'curve.transform':
    case 'curve.array':
    case 'curve.fillet':
    case 'curve.splitAtIntersections':
      return { ...command, idSeed: command.idSeed ?? `ops_${suffix}` };
    case 'shape.add':
      return { ...command, idSeed: command.idSeed ?? `shape_${suffix}` };
    case 'svg.import':
      return {
        ...command,
        sketchId: command.sketchId ?? `sk_${suffix}`,
        featureId: command.featureId ?? `feat_${suffix}`,
        idSeed: command.idSeed ?? `svg_${suffix}`
      };
    case 'curves.paste':
      return { ...command, idSeed: command.idSeed ?? `paste_${suffix}` };
    case 'material.batch.add':
      return { ...command, batchId: command.batchId ?? `mat_${suffix}` };
    case 'calibration.add':
      return { ...command, calibrationId: command.calibrationId ?? `cal_${suffix}` };
    case 'export.add':
      return { ...command, exportId: command.exportId ?? `exp_${suffix}` };
    case 'strand.add':
      return {
        ...command,
        strandId: command.strandId ?? `str_${suffix}`,
        featureId: command.featureId ?? `feat_${suffix}`
      };
    case 'strand.fromSelection':
      return {
        ...command,
        sketchId: command.sketchId ?? `sk_${suffix}`,
        sketchFeatureId: command.sketchFeatureId ?? `feat_sk_${suffix}`,
        strandId: command.strandId ?? `str_${suffix}`,
        strandFeatureId: command.strandFeatureId ?? `feat_str_${suffix}`,
        curves: command.curves.map((curve, index) => ({
          ...curve,
          curveId: curve.curveId ?? `crv_${suffix}_${index + 1}`
        }))
      };
    case 'sketch.mirrorX':
      return {
        ...command,
        targetSketchId: command.targetSketchId ?? `sk_${suffix}`,
        featureId: command.featureId ?? `feat_${suffix}`
      };
    case 'jig.generate':
      return {
        ...command,
        jigId: command.jigId ?? `jig_${suffix}`,
        featureId: command.featureId ?? `feat_${suffix}`
      };
    case 'product.generate':
      return {
        ...command,
        sketchId: command.sketchId ?? `sk_${suffix}`,
        strandId: command.strandId ?? `str_${suffix}`,
        sketchFeatureId: command.sketchFeatureId ?? `feat_sk_${suffix}`,
        strandFeatureId: command.strandFeatureId ?? `feat_str_${suffix}`,
        jigId: command.jig ? command.jigId ?? `jig_${suffix}` : command.jigId,
        jigFeatureId: command.jig ? command.jigFeatureId ?? `feat_jig_${suffix}` : command.jigFeatureId
      };
    case 'weave.generate':
      return {
        ...command,
        weaveId: command.weaveId ?? `wv_${suffix}`,
        featureId: command.featureId ?? `feat_${suffix}`
      };
    case 'weave.convert':
      return {
        ...command,
        weaveId: command.weaveId ?? `wv_${suffix}`,
        featureId: command.featureId ?? `feat_${suffix}`,
        sketchId: command.sketchId ?? `wsk_${suffix}`
      };
    case 'weave.createBaseSketch':
      return { ...command, sketchId: command.sketchId ?? `wsk_base_${suffix}` };
    case 'fixture.add':
      return { ...command, fixtureId: command.fixtureId ?? `fix_${suffix}` };
    case 'calibration.measurement.add':
      return { ...command, measurementId: command.measurementId ?? `msr_${suffix}` };
    case 'physicalTest.specimen.add':
      return { ...command, specimenId: command.specimenId ?? `spc_${suffix}` };
    case 'physicalTest.result.record':
      return { ...command, resultId: command.resultId ?? `res_${suffix}` };
    case 'component.add':
      return {
        ...command,
        componentId: command.componentId ?? `cmp_${suffix}`,
        featureId: command.featureId ?? `feat_${suffix}`
      };
    case 'component.setOutline':
      return { ...command, outlineId: command.outlineId ?? `cmp_outline_${suffix}` };
    case 'group.add':
      return {
        ...command,
        groupId: command.groupId ?? `grp_${suffix}`,
        featureId: command.featureId ?? `feat_${suffix}`
      };
    case 'group.transform':
      return { ...command, idSeed: command.idSeed ?? `grp_${suffix}` };
    case 'group.paste':
      return {
        ...command,
        groupId: command.groupId ?? `grp_${suffix}`,
        featureId: command.featureId ?? `feat_${suffix}`,
        idSeed: command.idSeed ?? `grp_paste_${suffix}`
      };
    case 'library.add':
      return { ...command, libraryId: command.libraryId ?? `lib_${suffix}` };
    case 'recipe.insert':
      return {
        ...command,
        sketchId: command.sketchId ?? `sk_${suffix}`,
        sketchFeatureId: command.sketchFeatureId ?? `feat_sk_${suffix}`,
        groupId: command.groupId ?? `grp_${suffix}`,
        featureId: command.featureId ?? `feat_${suffix}`,
        idSeed: command.idSeed ?? `rcp_${suffix}`
      };
    default:
      return command;
  }
}

function finitePoint(point: { x: number; y: number }, label: string): void {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    throw new Error(`${label} must have finite x/y coordinates`);
  }
}

/** Find a parameter by id or by name. */
function findParameter(project: Project, command: { parameterId?: ObjectId; name?: string }): Parameter | undefined {
  if (command.parameterId && project.parameters[command.parameterId]) return project.parameters[command.parameterId];
  if (command.name) {
    const found = Object.values(project.parameters).find((parameter) => parameter.name === command.name);
    if (found) return found;
  }
  return undefined;
}

function validateSegment(kind: 'line' | 'arc' | 'cubic', segment: CurveSegment): void {
  if (segment.type !== kind) throw new Error(`Segment type ${segment.type} does not match curve kind ${kind}`);
  if (segment.type === 'line') {
    finitePoint(segment.start, 'line start');
    finitePoint(segment.end, 'line end');
    return;
  }
  if (segment.type === 'arc') {
    finitePoint(segment.center, 'arc center');
    if (!Number.isFinite(segment.radiusMm) || segment.radiusMm <= 0) {
      throw new Error('Arc radius must be a positive finite number');
    }
    if (!Number.isFinite(segment.startAngleRad) || !Number.isFinite(segment.sweepAngleRad)) {
      throw new Error('Arc angles must be finite');
    }
    return;
  }
  finitePoint(segment.p0, 'cubic p0');
  finitePoint(segment.p1, 'cubic p1');
  finitePoint(segment.p2, 'cubic p2');
  finitePoint(segment.p3, 'cubic p3');
}

function featureMaterialBatchId(project: Project, featureId: ObjectId): ObjectId | undefined {
  const feature = project.features[featureId];
  if (!feature) return undefined;
  const object = project.objects[feature.objectId];
  if (object?.type === 'strand') return object.materialBatchId;
  if (object?.type === 'weave') return object.materialBatchId;
  if (object?.type === 'sketch') {
    const strand = Object.values(project.objects).find((o) => o.type === 'strand' && o.sketchId === object.id);
    return strand?.type === 'strand' ? strand.materialBatchId : undefined;
  }
  return undefined;
}

function assertCanSetReleaseLabel(project: Project, featureId: ObjectId, label: FeatureReleaseLabel): void {
  const feature = project.features[featureId];
  if (!feature) throw new Error(`Unknown feature: ${featureId}`);
  if (label === 'Preview') return;
  const batchId = featureMaterialBatchId(project, featureId);
  const directAccepted = Object.values(project.testResults).some((r) => {
    if (!r.accepted) return false;
    const specimen = project.specimens[r.specimenId];
    return specimen && (specimen.featureId === featureId || (specimen.strandId && project.objects[specimen.strandId]?.id === feature.objectId));
  });
  const batchAccepted = batchId ? hasAcceptedResultForBatch(project.specimens, project.testResults, batchId) : false;
  if (!directAccepted && !batchAccepted) {
    throw new Error('ManufacturingValidated requires an accepted physical test result for the feature or its material batch');
  }
}

/** Build a component object from a creation spec (no validation; the caller validates). */
function buildComponent(id: ObjectId, spec: ComponentSpec): ComponentObject {
  const position = spec.position ? { ...spec.position } : { x: 0, y: 0 };
  switch (spec.kind) {
    case 'stone':
      return {
        type: 'stone',
        id,
        name: spec.name,
        position,
        widthMm: spec.widthMm,
        heightMm: spec.heightMm,
        depthMm: spec.depthMm,
        facetCount: spec.facetCount ?? 1,
        settingType: spec.settingType ?? 'wire-wrap',
        confidence: 'Preview'
      };
    case 'bead':
      return {
        type: 'bead',
        id,
        name: spec.name,
        position,
        outerDiameterMm: spec.outerDiameterMm,
        holeDiameterMm: spec.holeDiameterMm,
        material: spec.material,
        opacity: spec.opacity ?? 1,
        confidence: 'Preview'
      };
    case 'resin':
      return {
        type: 'resin',
        id,
        name: spec.name,
        position,
        widthMm: spec.widthMm,
        heightMm: spec.heightMm,
        depthMm: spec.depthMm,
        layerCount: spec.layerCount ?? 1,
        cureSchedule: spec.cureSchedule,
        confidence: 'Preview'
      };
    case 'finding':
      return {
        type: 'finding',
        id,
        name: spec.name,
        position,
        findingType: spec.findingType,
        wireDiameterMm: spec.wireDiameterMm,
        lengthMm: spec.lengthMm,
        holeDiameterMm: spec.holeDiameterMm,
        confidence: 'Preview'
      };
  }
}

/** Apply a kind-checked partial update to a component. */
function applyComponentUpdate(component: ComponentObject, changes: ComponentUpdate): ComponentObject {
  switch (changes.kind) {
    case 'stone': {
      const stone = component as StoneObject;
      const updated: StoneObject = {
        type: 'stone',
        id: stone.id,
        name: changes.name ?? stone.name,
        position: changes.position ? { ...changes.position } : stone.position,
        widthMm: changes.widthMm ?? stone.widthMm,
        heightMm: changes.heightMm ?? stone.heightMm,
        depthMm: changes.depthMm ?? stone.depthMm,
        facetCount: changes.facetCount ?? stone.facetCount,
        settingType: changes.settingType ?? stone.settingType,
        outline: stone.outline,
        parameterRefs: 'parameterRefs' in changes ? changes.parameterRefs : stone.parameterRefs,
        confidence: stone.confidence
      };
      const visible = changes.visible === undefined ? stone.visible : changes.visible ? undefined : false;
      if (visible !== undefined) updated.visible = visible;
      return updated;
    }
    case 'bead': {
      const bead = component as BeadObject;
      const updated: BeadObject = {
        type: 'bead',
        id: bead.id,
        name: changes.name ?? bead.name,
        position: changes.position ? { ...changes.position } : bead.position,
        outerDiameterMm: changes.outerDiameterMm ?? bead.outerDiameterMm,
        holeDiameterMm: changes.holeDiameterMm ?? bead.holeDiameterMm,
        material: changes.material ?? bead.material,
        opacity: changes.opacity ?? bead.opacity,
        outline: bead.outline,
        parameterRefs: 'parameterRefs' in changes ? changes.parameterRefs : bead.parameterRefs,
        confidence: bead.confidence
      };
      const visible = changes.visible === undefined ? bead.visible : changes.visible ? undefined : false;
      if (visible !== undefined) updated.visible = visible;
      return updated;
    }
    case 'resin': {
      const resin = component as ResinObject;
      const updated: ResinObject = {
        type: 'resin',
        id: resin.id,
        name: changes.name ?? resin.name,
        position: changes.position ? { ...changes.position } : resin.position,
        widthMm: changes.widthMm ?? resin.widthMm,
        heightMm: changes.heightMm ?? resin.heightMm,
        depthMm: changes.depthMm ?? resin.depthMm,
        layerCount: changes.layerCount ?? resin.layerCount,
        cureSchedule: changes.cureSchedule ?? resin.cureSchedule,
        outline: resin.outline,
        parameterRefs: 'parameterRefs' in changes ? changes.parameterRefs : resin.parameterRefs,
        confidence: resin.confidence
      };
      const visible = changes.visible === undefined ? resin.visible : changes.visible ? undefined : false;
      if (visible !== undefined) updated.visible = visible;
      return updated;
    }
    case 'finding': {
      const finding = component as FindingObject;
      const updated: FindingObject = {
        type: 'finding',
        id: finding.id,
        name: changes.name ?? finding.name,
        position: changes.position ? { ...changes.position } : finding.position,
        findingType: changes.findingType ?? finding.findingType,
        wireDiameterMm: changes.wireDiameterMm ?? finding.wireDiameterMm,
        lengthMm: changes.lengthMm ?? finding.lengthMm,
        holeDiameterMm: changes.holeDiameterMm ?? finding.holeDiameterMm,
        outline: finding.outline,
        parameterRefs: 'parameterRefs' in changes ? changes.parameterRefs : finding.parameterRefs,
        confidence: finding.confidence
      };
      const visible = changes.visible === undefined ? finding.visible : changes.visible ? undefined : false;
      if (visible !== undefined) updated.visible = visible;
      return updated;
    }
  }
}

function requireWeave(project: Project, weaveId: ObjectId): WeaveObject {
  const object = project.objects[weaveId];
  if (!object || object.type !== 'weave') throw new Error(`Unknown weave: ${weaveId}`);
  return object;
}

/** The recipe of a weave. Legacy weaves are upgraded on the fly. */
function recipeFor(object: WeaveObject): WeaveRecipe {
  if (object.recipe) return object.recipe;
  const params: WeaveRecipeParams = {
    widthMm: object.widthMm,
    heightMm: object.heightMm,
    endCount: object.warpCount,
    pickCount: object.weftCount,
    baseWireMm: object.wireDiameterMm,
    weaveWireMm: object.wireDiameterMm,
    bendFactor: 2,
    clearanceMm: 0.05,
    tailMm: 5,
    allowBow: true,
    cylinderRadiusMm: null
  };
  return buildRecipe({ kind: 'library', patternId: object.pattern === 'twill2' ? 'twill2' : 'plain' }, params);
}

function validateRecipeParams(params: WeaveRecipeParams): void {
  const technique = params.technique ?? 'weave';
  if (technique === 'weave') {
    if (!(params.widthMm > 0)) throw new Error('Weave width must be positive');
    if (!(params.heightMm > 0)) throw new Error('Weave height must be positive');
    if (!Number.isInteger(params.endCount) || params.endCount < 1) throw new Error('Weave needs at least one base wire');
    if (!Number.isInteger(params.pickCount) || params.pickCount < 1) throw new Error('Weave needs at least one pick');
    if (!(params.baseWireMm > 0) || !(params.weaveWireMm > 0)) throw new Error('Wire diameters must be positive');
  } else if (technique === 'shape') {
    if (!Number.isInteger(params.endCount) || params.endCount < 1) throw new Error('A woven shape needs at least one base wire');
    if (!Number.isInteger(params.pickCount) || params.pickCount < 1) throw new Error('A woven shape needs at least one station');
    if (!(params.baseWireMm > 0) || !(params.weaveWireMm > 0)) throw new Error('Wire diameters must be positive');
    if (!params.outline || params.outline.segments.length === 0) throw new Error('A woven shape needs an outline');
    if (params.stackPitchMm !== undefined && !(params.stackPitchMm > 0)) throw new Error('The stack pitch must be positive');
    if (params.nestStepMm !== undefined && !(params.nestStepMm > 0)) throw new Error('The nest step must be positive');
  } else if (!(params.lengthMm && params.lengthMm > 0)) {
    throw new Error('The length must be positive');
  }
  if (!(params.bendFactor > 0)) throw new Error('Bend factor must be positive');
  if (params.clearanceMm < 0) throw new Error('Clearance cannot be negative');
  if (params.tailMm < 0) throw new Error('Tail length cannot be negative');
  if (params.cylinderRadiusMm !== null && !(params.cylinderRadiusMm > 0)) {
    throw new Error('Cylinder radius must be positive');
  }
  if (technique === 'cord') {
    if (!Number.isInteger(params.strandCount) || (params.strandCount ?? 0) < 2) {
      throw new Error('A twisted cord needs at least two strands');
    }
    if (!(params.strandWireMm && params.strandWireMm > 0)) throw new Error('The strand diameter must be positive');
    if (!(params.layLengthMm && params.layLengthMm > 0)) throw new Error('The lay length must be positive');
    if (params.coreWireMm !== undefined && params.coreWireMm < 0) throw new Error('The core diameter cannot be negative');
  }
  if (technique === 'whip') {
    if (!(params.coreWireMm && params.coreWireMm > 0)) throw new Error('The core diameter must be positive');
    if (!(params.whipWireMm && params.whipWireMm > 0)) throw new Error('The whipping wire diameter must be positive');
    if (!(params.pitchMm && params.pitchMm > 0)) throw new Error('The coil pitch must be positive');
    if (params.turns === undefined || !Number.isFinite(params.turns) || params.turns < 0) {
      throw new Error('The number of coils cannot be negative');
    }
  }
}

/** The default name of a new technique. */
function defaultWeaveName(technique: WeaveTechnique, params: WeaveRecipeParams): string {
  if (technique === 'cord') return `Cord ${params.strandCount ?? CORD_DEFAULTS.strandCount}×${params.lengthMm ?? CORD_DEFAULTS.lengthMm} mm`;
  if (technique === 'whip') return `Whip ${params.turns ?? WHIP_DEFAULTS.turns} turns`;
  if (technique === 'shape') return 'Woven shape';
  return `Weave ${params.widthMm}x${params.heightMm} mm`;
}

/**
 * The outline a shape weave bends its base wires into.
 *
 * The outline can be given directly, taken from a sketch, or — when nothing
 * is asked for — be a plain circle, so that a woven shape works out of the
 * box and the maker shapes it afterwards.
 */
function resolveShapeOutline(
  project: Project,
  source: { outline?: ShapeOutline; sketchId?: ObjectId; curveIds?: string[] }
): ShapeOutline {
  if (source.outline && source.outline.segments.length > 0) return source.outline;
  if (source.sketchId) {
    const sketch = project.objects[source.sketchId];
    if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${source.sketchId}`);
    return outlineFromSketch(sketch, source.curveIds);
  }
  return circleOutline(20);
}

/**
 * The outline of a shape weave that follows its sketch.
 *
 * A shape weave keeps a snapshot of the shape it was made from, so that the
 * piece does not change under the maker's feet. When the maker asks it to
 * follow the sketch, the outline is read from the sketch again before the
 * piece is rebuilt.
 */
function followSketchOutline(project: Project, outline: ShapeOutline | undefined): ShapeOutline | undefined {
  if (!outline?.sketchId) return outline;
  const sketch = project.objects[outline.sketchId];
  if (!sketch || sketch.type !== 'sketch') return outline;
  return outlineFromSketch(sketch, outline.curveIds);
}

/**
 * Rebuild a version 2 weave object from a recipe and its overrides.
 *
 * E28: the weaving goes through the provider contract — the core does not
 * call the solver itself, so the fork can take the algorithm over. The
 * provider gets the object as it is in the document, so a fork can read what
 * it needs from it before it rebuilds.
 */
function buildWeaveV2(
  current: WeaveObject,
  recipe: WeaveRecipe,
  overrides: WeaveOverrides,
  materialBatchId?: ObjectId,
  placement?: WeavePlacement
): WeaveObject {
  const provider = resolveWeaveProvider();
  const { object } = provider.rebuild({
    object: { ...current, materialBatchId },
    recipe,
    overrides
  });
  // Placement and editable contents belong to the document, not the provider.
  const owned: WeaveObject = current.sketchContents ? { ...object, sketchContents: current.sketchContents } : object;
  const stand = placement ?? current.placement;
  if (!stand) return owned;
  const { placement: _dropped, ...rest } = owned;
  return { ...rest, placement: stand };
}

/** The pattern source of a weave.generate command. */
function weaveSourceFromCommand(command: Extract<Command, { type: 'weave.generate' }>): WeaveSource {
  if (command.draft) return { kind: 'draft', draft: command.draft };
  if (command.seed !== undefined) return { kind: 'random', seed: command.seed };
  const pattern = findPattern(command.pattern);
  if (!pattern) throw new Error(`Unknown weave pattern: ${command.pattern}`);
  return { kind: 'library', patternId: pattern.id };
}

/**
 * The value a specimen is expected to show.
 *
 * A specimen that points at a weave feature and names a bench quantity gets
 * the solver's prediction, so the maker measures one number and the app knows
 * what it should be.
 */
function expectedForSpecimen(
  project: Project,
  specimen: Omit<PhysicalTestSpecimen, 'id'>
): PhysicalTestSpecimen['expected'] {
  const quantity = specimen.quantity;
  if (!quantity || !specimen.featureId) return undefined;
  const feature = project.features[specimen.featureId];
  if (!feature) return undefined;
  const object = project.objects[feature.objectId];
  if (object?.type !== 'weave') return undefined;
  const def = weaveMeasurementDef(quantity);
  if (!def) return undefined;
  const metrics = object.metrics;
  if (!metrics) return undefined;
  return predictWeaveMeasurement(metrics, def.kind as WeaveMeasurementKind, object.materialBatchId);
}

/**
 * Apply an affine matrix to a set of curves of a sketch.
 *
 * An arc that cannot survive a non-uniform scale is split into cubics: the
 * first piece keeps the id of the arc, the extra pieces become new curves.
 * The ids of the extra curves are returned, so a group can take them into its
 * membership.
 */
function transformSketchCurves(
  sketch: SketchObject,
  curveIds: ObjectId[],
  m: Affine,
  idSeed: string
): { sketch: SketchObject; addedCurveIds: ObjectId[] } {
  const similarity = isSimilarity(m);
  let expandCounter = 0;
  const nextExpandedId = () => `${idSeed}_x${(expandCounter += 1)}`;
  for (const id of curveIds) {
    if (!sketch.curves[id]) throw new Error(`Unknown curve in sketch: ${id}`);
  }
  const curvesOut: SketchObject['curves'] = {};
  const outCurveIds: ObjectId[] = [];
  const addedCurveIds: ObjectId[] = [];
  for (const curveId of sketch.curveIds) {
    const record = sketch.curves[curveId];
    if (!record) throw new Error(`Sketch ${sketch.id} references missing curve ${curveId}`);
    if (!curveIds.includes(curveId)) {
      curvesOut[curveId] = record;
      outCurveIds.push(curveId);
      continue;
    }
    if (record.segment.type === 'arc' && !similarity) {
      const pieces = arcToCubics(record.segment).map((piece) => transformSegment(piece, m));
      curvesOut[curveId] = { ...record, kind: 'cubic', closed: false, segment: pieces[0] };
      outCurveIds.push(curveId);
      for (const piece of pieces.slice(1)) {
        const newId = nextExpandedId();
        curvesOut[newId] = { ...record, id: newId, kind: 'cubic', closed: false, segment: piece };
        outCurveIds.push(newId);
        addedCurveIds.push(newId);
      }
    } else {
      const segment = transformSegment(record.segment, m);
      curvesOut[curveId] = { ...record, kind: segment.type, segment };
      outCurveIds.push(curveId);
    }
  }
  return { sketch: { ...sketch, curves: curvesOut, curveIds: outCurveIds }, addedCurveIds };
}

function embeddedTarget(object: WeaveObject, baseKey?: string): EmbeddedWeaveSketch {
  const contents = object.sketchContents;
  if (!contents) throw new Error('This weave has no embedded sketches');
  const target = baseKey ? contents.baseWires[baseKey] : contents.master;
  if (!target) throw new Error(baseKey ? `No embedded sketch for ${baseKey}` : 'The weave has no embedded master sketch');
  return target;
}

function embeddedSketch(project: Project, target: EmbeddedWeaveSketch): SketchObject {
  const sketch = project.objects[target.sketchId];
  if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown embedded sketch: ${target.sketchId}`);
  return sketch;
}

function curvesForEmbedded(sketch: SketchObject, target: EmbeddedWeaveSketch) {
  return target.curveIds.map((id) => {
    const curve = sketch.curves[id];
    if (!curve) throw new Error(`Embedded sketch ${sketch.id} is missing curve ${id}`);
    return { id, segment: curve.segment };
  });
}

/** Resolve document-owned sketches to the plain geometry expected by a weave provider. */
function resolveEmbeddedGeometry(project: Project, object: WeaveObject): {
  contents: NonNullable<WeaveObject['sketchContents']>;
  outline: ShapeOutline;
  wirePaths: Record<string, Path3D>;
} {
  const contents = object.sketchContents;
  if (!contents) throw new Error('This weave has no embedded sketches');
  const masterSketch = embeddedSketch(project, contents.master);
  const canonical = canonicalizeOutlineCurves(curvesForEmbedded(masterSketch, contents.master), {
    toleranceMm: project.tolerances.modellingMm,
    sketchId: masterSketch.id
  });
  const master: EmbeddedWeaveSketch = {
    ...contents.master,
    curveIds: canonical.curveIds,
    seamCurveId: canonical.seamCurveId,
    seamEnd: canonical.seamEnd,
    winding: canonical.winding
  };
  const outline = applySketchWarps(canonical.outline, master.warp);
  const baseWires: NonNullable<WeaveObject['sketchContents']>['baseWires'] = {};
  const wirePaths: Record<string, Path3D> = {};
  for (const [baseKey, current] of Object.entries(contents.baseWires)) {
    const sketch = embeddedSketch(project, current);
    const curves = curvesForEmbedded(sketch, current);
    const sourceOutline = outlineFromCurves(curves, sketch.id);
    const warped = applySketchWarps(sourceOutline, current.warp);
    wirePaths[baseKey] = pathFromShapeSegments(warped.segments, {
      closed: current.closed,
      zMm: current.zMm ?? 0,
      toleranceMm: project.tolerances.modellingMm
    });
    baseWires[baseKey] = { ...current };
  }
  return { contents: { ...contents, master, baseWires }, outline, wirePaths };
}

function assertSmartWeaveValid(weave: WeaveObject): void {
  if (weave.recipe?.params.shapeSemanticsVersion !== 2) return;
  const fatal = weave.diagnostics?.find((diagnostic) => diagnostic.severity === 'error');
  if (fatal) throw new Error(fatal.fix ? `${fatal.message} ${fatal.fix}` : fatal.message);
}

function rebuildSmartWeave(
  project: Project,
  current: WeaveObject,
  recipe: WeaveRecipe,
  overrides: WeaveOverrides
): WeaveObject {
  if (!current.sketchContents) {
    const legacy = buildWeaveV2(current, recipe, overrides, current.materialBatchId);
    assertSmartWeaveValid(legacy);
    return legacy;
  }
  const resolved = resolveEmbeddedGeometry(project, current);
  const nextRecipe = buildRecipe(recipe.source, { ...recipe.params, outline: resolved.outline });
  const nextOverrides: WeaveOverrides = {
    ...overrides,
    wirePaths: { ...(overrides.wirePaths ?? {}), ...resolved.wirePaths }
  };
  const withContents = { ...current, sketchContents: resolved.contents };
  const weave = buildWeaveV2(withContents, nextRecipe, nextOverrides, current.materialBatchId);
  assertSmartWeaveValid(weave);
  return weave;
}

function pathEndpoints(path: Path3D): { start: { x: number; y: number; z: number }; end: { x: number; y: number; z: number } } {
  const first = path.elements[0];
  const last = path.elements[path.elements.length - 1];
  if (!first || !last) throw new Error('A base wire needs path geometry');
  return {
    start: first.kind === 'line' ? first.from : pathArcStart(first),
    end: last.kind === 'line' ? last.to : pathArcEnd(last)
  };
}

/** Capture a solved base path as editable 2D sketch curves, retaining its weave height. */
function sketchFromBasePath(weaveId: ObjectId, baseKey: string, sketchId: ObjectId, path: Path3D): {
  sketch: SketchObject;
  target: EmbeddedWeaveSketch;
} {
  const ends = pathEndpoints(path);
  const z = ends.start.z;
  const planar = path.elements.every((element) => {
    if (element.kind === 'line') return Math.abs(element.from.z - z) < 1e-6 && Math.abs(element.to.z - z) < 1e-6;
    return Math.abs(element.center.z - z) < 1e-6 && Math.abs(element.normal.z) > 1 - 1e-6 && Math.abs(element.basisU.z) < 1e-6;
  });
  const curves: SketchObject['curves'] = {};
  const curveIds: ObjectId[] = [];
  const add = (segment: import('../geometry/curves').CurveSegment, index: number): void => {
    const id = `${sketchId}_curve_${index}`;
    curves[id] = { id, kind: segment.type, closed: false, segment };
    curveIds.push(id);
  };
  if (planar) {
    path.elements.forEach((element, index) => {
      if (element.kind === 'line') {
        add({ type: 'line', start: { x: element.from.x, y: element.from.y }, end: { x: element.to.x, y: element.to.y } }, index);
      } else {
        const basisAngle = Math.atan2(element.basisU.y, element.basisU.x);
        add({
          type: 'arc',
          center: { x: element.center.x, y: element.center.y },
          radiusMm: element.radiusMm,
          startAngleRad: basisAngle + element.startAngleRad,
          sweepAngleRad: element.sweepAngleRad * Math.sign(element.normal.z)
        }, index);
      }
    });
  } else {
    const points = pathSample(path, Math.max(16, Math.min(128, Math.ceil(path.lengthMm))));
    points.slice(1).forEach((point, index) => add({
      type: 'line',
      start: { x: points[index].x, y: points[index].y },
      end: { x: point.x, y: point.y }
    }, index));
  }
  const closed = Math.hypot(ends.start.x - ends.end.x, ends.start.y - ends.end.y, ends.start.z - ends.end.z) < 1e-5;
  return {
    sketch: {
      type: 'sketch',
      id: sketchId,
      name: `${weaveId} ${baseKey} sketch`,
      curveIds,
      curves,
      confidence: 'Preview',
      weaveOwner: { weaveId, target: 'base', baseKey }
    },
    target: {
      sketchId,
      curveIds,
      closed,
      warp: [],
      zMm: z,
      seamCurveId: curveIds[0],
      seamEnd: 'start'
    }
  };
}

/**
 * Commands that can change a driver of a relation. After such a command the
 * derived geometry is recomputed, so one command is enough to move a whole
 * parametric family (E23-T5).
 */
const RECOMPUTE_COMMANDS: ReadonlySet<Command['type']> = new Set<Command['type']>([
  'parameter.add',
  'parameter.set',
  'parameter.remove',
  'component.add',
  'component.update',
  'component.remove',
  'component.setOutline',
  'curve.remove',
  'relation.add',
  'relation.remove',
  'relation.update',
  'recipe.insert'
]);

export function applyCommand(project: Project, command: Command): Project {
  let next = applyCommandInner(project, command);
  const sketchId = 'sketchId' in command && typeof command.sketchId === 'string' ? command.sketchId : undefined;
  const editedSketch = sketchId ? next.objects[sketchId] : undefined;
  if (editedSketch?.type === 'sketch' && editedSketch.weaveOwner) {
    const owner = editedSketch.weaveOwner;
    const current = requireWeave(next, owner.weaveId);
    const contents = current.sketchContents!;
    const target = embeddedTarget(current, owner.target === 'base' ? owner.baseKey : undefined);
    const syncedTarget = { ...target, curveIds: [...editedSketch.curveIds] };
    const syncedContents = owner.target === 'base' && owner.baseKey
      ? { ...contents, baseWires: { ...contents.baseWires, [owner.baseKey]: syncedTarget } }
      : { ...contents, master: syncedTarget };
    const synced = { ...current, sketchContents: syncedContents };
    const rebuilt = rebuildSmartWeave(next, synced, recipeFor(synced), synced.overrides ?? emptyOverrides());
    next = { ...next, objects: { ...next.objects, [rebuilt.id]: rebuilt } };
  }
  if (!RECOMPUTE_COMMANDS.has(command.type)) return next;
  return recomputeRelations(next);
}

function applyCommandInner(project: Project, command: Command): Project {
  if (command.projectId !== project.id) {
    throw new Error(`Command project ${command.projectId} does not match document ${project.id}`);
  }
  switch (command.type) {
    case 'project.setName':
      return { ...project, name: command.name, modifiedAt: command.at };
    case 'project.setTolerances':
      validateTolerances(command.tolerances);
      return { ...project, tolerances: { ...command.tolerances }, modifiedAt: command.at };
    case 'project.updateSettings': {
      const name = command.name.trim();
      if (!name) throw new Error('Project name is required');
      validateTolerances(command.tolerances);
      return {
        ...project,
        name,
        tolerances: { ...command.tolerances },
        modifiedAt: command.at
      };
    }
    case 'project.setTolerance': {
      const tolerances = { ...project.tolerances, [command.key]: command.value };
      validateTolerances(tolerances);
      return { ...project, tolerances, modifiedAt: command.at };
    }
    case 'parameter.add': {
      const id = command.parameterId!;
      if (Object.values(project.parameters).some((p) => p.name === command.name)) {
        throw new Error(`Parameter name already exists: ${command.name}`);
      }
      return {
        ...project,
        modifiedAt: command.at,
        parameters: {
          ...project.parameters,
          [id]: { id, name: command.name, expression: command.expression }
        }
      };
    }
    case 'parameter.set': {
      const parameter = findParameter(project, command);
      if (!parameter) throw new Error(`Unknown parameter: ${command.parameterId ?? command.name}`);
      const candidate: Parameter = { ...parameter, expression: command.expression };
      const evaluated = evaluateParameters({ ...project.parameters, [parameter.id]: candidate });
      const result = evaluated[parameter.name];
      if (result.value === undefined) {
        throw new Error(`Parameter expression failed: ${result.error ?? 'the expression is not a finite number'}`);
      }
      return {
        ...project,
        modifiedAt: command.at,
        parameters: { ...project.parameters, [parameter.id]: candidate }
      };
    }
    case 'parameter.remove': {
      const parameter = findParameter(project, command);
      if (!parameter) throw new Error(`Unknown parameter: ${command.parameterId ?? command.name}`);
      const parameters = { ...project.parameters };
      delete parameters[parameter.id];
      return { ...project, modifiedAt: command.at, parameters };
    }
    case 'relation.add': {
      const relationId = command.relationId!;
      if (project.relations[relationId]) throw new Error(`Relation id already exists: ${relationId}`);
      const relation = normalizeRelation(project, relationFromSpec(relationId, command.relation));
      validateRelation(relation, project);
      const existing = Object.values(project.relations);
      const cycle = wouldCreateCycle(existing, relation);
      if (cycle) throw new Error(`Relation cycle rejected: ${cycle.join(' -> ')}`);
      const targetKey = relationEntityKey(relation.target);
      const clash = existing.find((other) => relationEntityKey(other.target) === targetKey);
      if (clash) throw new Error(`Another relation already drives this target: ${clash.id}`);
      return {
        ...project,
        modifiedAt: command.at,
        relations: { ...project.relations, [relationId]: relation }
      };
    }
    case 'relation.remove': {
      if (!project.relations[command.relationId]) throw new Error(`Unknown relation: ${command.relationId}`);
      const relations = { ...project.relations };
      delete relations[command.relationId];
      return { ...project, modifiedAt: command.at, relations };
    }
    case 'relation.update': {
      const existing = project.relations[command.relationId];
      if (!existing) throw new Error(`Unknown relation: ${command.relationId}`);
      const allowedFields = new Set<string>([
        ...(['wrapAround', 'tangentTo'] as const).includes(existing.type as 'wrapAround' | 'tangentTo') ? ['clearanceMm'] : [],
        ...(existing.type === 'wrapAround' ? ['wireDiameterMm', 'cornerRadiusMm'] : []),
        ...(existing.type === 'offsetFrom' ? ['distanceMm'] : []),
        ...(existing.type === 'symmetricTo' ? ['axis', 'origin'] : []),
        'enabled'
      ]);
      for (const field of Object.keys(command.changes)) {
        if (!allowedFields.has(field)) throw new Error(`Field ${field} cannot be changed on a ${existing.type} relation`);
      }
      const relation = { ...existing, ...command.changes, id: existing.id } as Relation;
      validateRelation(relation, project);
      const others = Object.values(project.relations).filter((other) => other.id !== existing.id);
      const cycle = wouldCreateCycle(others, relation);
      if (cycle) throw new Error(`Relation cycle rejected: ${cycle.join(' -> ')}`);
      const targetKey = relationEntityKey(relation.target);
      const clash = others.find((other) => relationEntityKey(other.target) === targetKey);
      if (clash) throw new Error(`Another relation already drives this target: ${clash.id}`);
      return {
        ...project,
        modifiedAt: command.at,
        relations: { ...project.relations, [existing.id]: relation }
      };
    }
    case 'sketch.add': {
      const sketchId = command.sketchId!;
      const featureId = command.featureId!;
      if (project.objects[sketchId]) throw new Error(`Object id already exists: ${sketchId}`);
      if (project.features[featureId]) throw new Error(`Feature id already exists: ${featureId}`);
      const name = command.name.trim();
      if (!name) throw new Error('Sketch name is required');
      const sketch: SketchObject = {
        type: 'sketch',
        id: sketchId,
        name,
        curveIds: [],
        curves: {},
        confidence: 'Preview'
      };
      const feature: Feature = {
        id: featureId,
        kind: 'sketch',
        name,
        objectId: sketchId,
        confidence: 'Preview',
        calculationConfidence: 'Exact'
      };
      return {
        ...project,
        modifiedAt: command.at,
        objectIds: [...project.objectIds, sketchId],
        objects: { ...project.objects, [sketchId]: sketch },
        featureIds: [...project.featureIds, featureId],
        features: { ...project.features, [featureId]: feature }
      };
    }
    case 'sketch.rename': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      const name = command.name.trim();
      if (!name) throw new Error('Sketch name is required');
      const renamed: SketchObject = { ...sketch, name };
      const feature = Object.values(project.features).find((f) => f.objectId === command.sketchId);
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [command.sketchId]: renamed },
        features: feature ? { ...project.features, [feature.id]: { ...feature, name } } : project.features
      };
    }
    case 'sketch.setUnderlay': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      if (command.underlay === null) {
        if (!sketch.underlay) {
          throw new Error(`Sketch ${command.sketchId} has no underlay to remove`);
        }
        const { underlay: _removed, ...rest } = sketch;
        return {
          ...project,
          modifiedAt: command.at,
          objects: { ...project.objects, [command.sketchId]: rest as SketchObject }
        };
      }
      validateUnderlay(command.underlay);
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [command.sketchId]: { ...sketch, underlay: command.underlay } }
      };
    }
    case 'stroke.add': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      if (command.curves.length === 0) throw new Error('stroke.add needs at least one segment');
      if (command.curves.length > 512) throw new Error('stroke.add is limited to 512 segments');
      const idSeed = command.idSeed!;
      const curves: SketchObject['curves'] = { ...sketch.curves };
      const curveIds = [...sketch.curveIds];
      command.curves.forEach((entry, index) => {
        validateSegment(entry.kind, entry.segment);
        const id = `${idSeed}_${index}` as ObjectId;
        if (curves[id]) throw new Error(`Curve id already exists in sketch: ${id}`);
        curves[id] = { id, kind: entry.kind, closed: false, segment: entry.segment };
        curveIds.push(id);
      });
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [sketch.id]: { ...sketch, curves, curveIds } }
      };
    }
    case 'curve.add': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      const curveId = command.curveId!;
      if (sketch.curves[curveId]) throw new Error(`Curve id already exists in sketch: ${curveId}`);
      validateSegment(command.kind, command.segment);
      const closed = command.closed ?? (command.segment.type === 'arc' && Math.abs(Math.abs(command.segment.sweepAngleRad) - 2 * Math.PI) < 1e-9);
      const updated: SketchObject = {
        ...sketch,
        curveIds: [...sketch.curveIds, curveId],
        curves: {
          ...sketch.curves,
          [curveId]: { id: curveId, kind: command.kind, closed, segment: command.segment }
        }
      };
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [sketch.id]: updated }
      };
    }
    case 'curve.setSegments': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      if (command.segments.length === 0) throw new Error('curve.setSegments requires at least one segment');
      for (const { curveId, segment } of command.segments) {
        const curve = sketch.curves[curveId];
        if (!curve) throw new Error(`Unknown curve in sketch: ${curveId}`);
        if (segment.type !== curve.kind) throw new Error(`Segment type ${segment.type} does not match curve kind ${curve.kind}`);
        validateSegment(curve.kind, segment);
      }
      const curves = { ...sketch.curves };
      for (const { curveId, segment } of command.segments) {
        curves[curveId] = { ...curves[curveId], segment };
      }
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [sketch.id]: { ...sketch, curves } }
      };
    }
    case 'curve.split': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      const curve = sketch.curves[command.curveId];
      if (!curve) throw new Error(`Unknown curve in sketch: ${command.curveId}`);
      if (!isValidCurveSplitPosition(command.t)) throw new Error(CURVE_SPLIT_POSITION_ERROR);
      const parts = splitSegment(curve.segment, command.t);
      if (!parts) throw new Error(`Curve kind ${curve.kind} cannot be split`);
      const newId = command.newCurveId!;
      if (sketch.curves[newId]) throw new Error(`Curve id already exists in sketch: ${newId}`);
      const index = sketch.curveIds.indexOf(command.curveId);
      const curveIds = [...sketch.curveIds];
      curveIds.splice(index + 1, 0, newId);
      const curves: SketchObject['curves'] = {
        ...sketch.curves,
        [curve.id]: { ...curve, segment: parts[0] },
        [newId]: { id: newId, kind: curve.kind, closed: false, segment: parts[1], wireDiameterMm: curve.wireDiameterMm }
      };
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [sketch.id]: { ...sketch, curves, curveIds } }
      };
    }
    case 'curve.remove': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      if (!sketch.curves[command.curveId]) throw new Error(`Unknown curve in sketch: ${command.curveId}`);
      const curves = { ...sketch.curves };
      delete curves[command.curveId];
      return {
        ...project,
        modifiedAt: command.at,
        // A relation that drives or is driven by the removed curve goes with it.
        relations: relationsWithoutEntity(project, command.curveId),
        // A group that held the removed curve loses the member.
        objects: {
          ...project.objects,
          ...groupsWithoutMember(project, command.curveId),
          [sketch.id]: { ...sketch, curves, curveIds: sketch.curveIds.filter((id) => id !== command.curveId) }
        }
      };
    }
    case 'curve.setWireDiameter': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      const curve = sketch.curves[command.curveId];
      if (!curve) throw new Error(`Unknown curve in sketch: ${command.curveId}`);
      if (command.diameterMm !== undefined && (!Number.isFinite(command.diameterMm) || command.diameterMm <= 0 || command.diameterMm > 10)) {
        throw new Error('Wire diameter must be within (0, 10] mm');
      }
      const updated = { ...curve };
      if (command.diameterMm === undefined) delete updated.wireDiameterMm;
      else updated.wireDiameterMm = command.diameterMm;
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [sketch.id]: { ...sketch, curves: { ...sketch.curves, [curve.id]: updated } } }
      };
    }
    case 'curve.transform': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      if (command.curveIds.length === 0) throw new Error('curve.transform requires at least one curve');
      const [a, b, c, d, tx, ty] = command.matrix;
      if (![a, b, c, d, tx, ty].every(Number.isFinite)) throw new Error('curve.transform matrix must be finite');
      const m: Affine = { a, b, c, d, tx, ty };
      if (Math.abs(affineDet(m)) < 1e-12) throw new Error('curve.transform matrix is singular');
      const idSeed = command.idSeed ?? 'ops';
      const { sketch: next } = transformSketchCurves(sketch, command.curveIds, m, idSeed);
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [sketch.id]: next }
      };
    }
    case 'curve.array': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      if (!Number.isInteger(command.count) || command.count < 1 || command.count > 256) {
        throw new Error('curve.array count must be an integer between 1 and 256');
      }
      if (![command.dx, command.dy, command.centerX, command.centerY, command.angleStepDeg].every(Number.isFinite)) {
        throw new Error('curve.array parameters must be finite');
      }
      const idSeed = command.idSeed ?? 'array';
      const curvesOut: SketchObject['curves'] = { ...sketch.curves };
      const curveIds = [...sketch.curveIds];
      for (let k = 1; k <= command.count; k += 1) {
        const m: Affine =
          command.mode === 'linear'
            ? translate(command.dx * k, command.dy * k)
            : rotateAbout(command.centerX, command.centerY, ((command.angleStepDeg * k) * Math.PI) / 180);
        for (const sourceId of command.curveIds) {
          const record = sketch.curves[sourceId];
          if (!record) throw new Error(`Unknown curve in sketch: ${sourceId}`);
          const newId = `${idSeed}_${k}_${sourceId.slice(-6)}`;
          if (curvesOut[newId]) throw new Error(`Array id collision: ${newId}`);
          curvesOut[newId] = { ...record, id: newId, segment: transformSegment(record.segment, m) };
          curveIds.push(newId);
        }
      }
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [sketch.id]: { ...sketch, curves: curvesOut, curveIds } }
      };
    }
    case 'curve.offset': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      const record = sketch.curves[command.curveId];
      if (!record) throw new Error(`Unknown curve in sketch: ${command.curveId}`);
      if (!Number.isFinite(command.distanceMm) || command.distanceMm === 0) throw new Error('Offset distance must be a non-zero finite number');
      const d = command.distanceMm;
      let segment: CurveSegment;
      if (record.segment.type === 'line') {
        const s = record.segment;
        const dx = s.end.x - s.start.x;
        const dy = s.end.y - s.start.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-9) throw new Error('Cannot offset a zero-length line');
        const nx = (-dy / len) * d;
        const ny = (dx / len) * d;
        segment = { type: 'line', start: { x: s.start.x + nx, y: s.start.y + ny }, end: { x: s.end.x + nx, y: s.end.y + ny } };
      } else if (record.segment.type === 'arc') {
        const radiusMm = record.segment.radiusMm + Math.sign(record.segment.sweepAngleRad || 1) * d;
        if (radiusMm <= 1e-6) throw new Error('Offset consumes the arc (radius would not stay positive)');
        segment = { ...record.segment, radiusMm };
      } else {
        throw new Error('Offset of cubics is not available yet');
      }
      const id = command.offsetId!;
      if (sketch.curves[id]) throw new Error(`Curve id already exists in sketch: ${id}`);
      return {
        ...project,
        modifiedAt: command.at,
        objects: {
          ...project.objects,
          [sketch.id]: {
            ...sketch,
            curveIds: [...sketch.curveIds, id],
            curves: { ...sketch.curves, [id]: { ...record, id, segment } }
          }
        }
      };
    }
    case 'curve.fillet': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      const [aId, bId] = command.curveIds;
      if (aId === bId) throw new Error('Fillet needs two distinct curves');
      const a = sketch.curves[aId];
      const b = sketch.curves[bId];
      if (!a || !b) throw new Error('Unknown curve for fillet');
      if (a.segment.type !== 'line' || b.segment.type !== 'line') throw new Error('Fillet requires two line segments');
      const { lineA, lineB, arc } = filletLines(a.segment, b.segment, command.radiusMm);
      const idSeed = command.idSeed ?? 'ops';
      const arcId = `${idSeed}_arc`;
      if (sketch.curves[arcId]) throw new Error(`Curve id already exists in sketch: ${arcId}`);
      const curves: SketchObject['curves'] = {
        ...sketch.curves,
        [aId]: { ...a, segment: lineA },
        [bId]: { ...b, segment: lineB },
        [arcId]: { id: arcId, kind: 'arc', closed: false, segment: arc, wireDiameterMm: a.wireDiameterMm ?? b.wireDiameterMm }
      };
      const index = Math.max(sketch.curveIds.indexOf(aId), sketch.curveIds.indexOf(bId));
      const curveIds = [...sketch.curveIds.slice(0, index + 1), arcId, ...sketch.curveIds.slice(index + 1)];
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [sketch.id]: { ...sketch, curves, curveIds } }
      };
    }
    case 'curve.splitAtIntersections': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      const [aId, bId] = command.curveIds;
      if (aId === bId) throw new Error('splitAtIntersections needs two distinct curves');
      const a = sketch.curves[aId];
      const b = sketch.curves[bId];
      if (!a || !b) throw new Error('Unknown curve for intersection split');
      if (a.segment.type === 'cubic' && b.segment.type === 'cubic') {
        throw new Error('Cubic–cubic intersections are not supported yet; split one side at a line or arc intersection first');
      }
      const { hits } = curveIntersections(a.segment, b.segment);
      if (hits.length === 0) throw new Error('No intersections between the selected curves');
      const idSeed = command.idSeed ?? 'split';
      const tsA = [...new Set(hits.map((h) => Math.round(h.t1 * 1e9) / 1e9))].sort((x, y) => x - y);
      const tsB = [...new Set(hits.map((h) => Math.round(h.t2 * 1e9) / 1e9))].sort((x, y) => x - y);
      const expand = (record: SketchObject['curves'][string], ts: number[], tag: string) => {
        const parts = splitAtMany(record.segment, ts);
        return parts.map((segment, i) => ({
          id: i === 0 ? record.id : `${idSeed}_${tag}${i}`,
          record: { ...record, id: i === 0 ? record.id : `${idSeed}_${tag}${i}`, kind: segment.type, closed: false, segment }
        }));
      };
      const partsA = expand(a, tsA, 'a');
      const partsB = expand(b, tsB, 'b');
      const replace = (ids: ObjectId[], target: ObjectId, parts: { id: string }[]) => {
        const out: ObjectId[] = [];
        for (const id of ids) {
          if (id === target) for (const p of parts) out.push(p.id);
          else out.push(id);
        }
        return out;
      };
      const curves: SketchObject['curves'] = { ...sketch.curves };
      delete curves[aId];
      delete curves[bId];
      for (const p of [...partsA, ...partsB]) curves[p.id] = p.record;
      const curveIds = replace(replace(sketch.curveIds, aId, partsA), bId, partsB);
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [sketch.id]: { ...sketch, curves, curveIds } }
      };
    }
    case 'shape.add': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      const pieces = shapePieces(command.shape, command.params); // throws on invalid params
      const idSeed = command.idSeed!;
      const curves: SketchObject['curves'] = { ...sketch.curves };
      const curveIds = [...sketch.curveIds];
      pieces.forEach((piece, i) => {
        const id = `${idSeed}_${i}` as ObjectId;
        if (curves[id]) throw new Error(`Curve id already exists in sketch: ${id}`);
        validateSegment(piece.kind, piece.segment);
        curves[id] = { id, kind: piece.kind, closed: false, segment: piece.segment };
        curveIds.push(id);
      });
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [sketch.id]: { ...sketch, curves, curveIds } }
      };
    }
    case 'svg.import': {
      const sketchId = command.sketchId!;
      const featureId = command.featureId!;
      if (project.objects[sketchId]) throw new Error(`Object id already exists: ${sketchId}`);
      if (project.features[featureId]) throw new Error(`Feature id already exists: ${featureId}`);
      const name = command.name.trim();
      if (!name) throw new Error('Import name is required');
      if (command.curves.length === 0) throw new Error('svg.import needs at least one curve');
      if (command.curves.length > 4096) throw new Error('svg.import is limited to 4096 curves per file');
      const idSeed = command.idSeed!;
      const curves: SketchObject['curves'] = {};
      const curveIds: ObjectId[] = [];
      command.curves.forEach((curve, i) => {
        const id = `${idSeed}_${i}` as ObjectId;
        validateSegment(curve.kind, curve.segment);
        curves[id] = { id, kind: curve.kind, closed: curve.closed ?? false, segment: curve.segment };
        curveIds.push(id);
      });
      const sketch: SketchObject = { type: 'sketch', id: sketchId, name, curveIds, curves, confidence: 'Preview' };
      const feature: Feature = { id: featureId, kind: 'sketch', name, objectId: sketchId, confidence: 'Preview', calculationConfidence: 'Exact' };
      return {
        ...project,
        modifiedAt: command.at,
        objectIds: [...project.objectIds, sketchId],
        objects: { ...project.objects, [sketchId]: sketch },
        featureIds: [...project.featureIds, featureId],
        features: { ...project.features, [featureId]: feature }
      };
    }
    case 'curves.paste': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      if (command.curves.length === 0) throw new Error('curves.paste needs at least one curve');
      if (command.curves.length > 512) throw new Error('curves.paste is limited to 512 curves');
      if (![command.offsetX, command.offsetY].every(Number.isFinite)) throw new Error('curves.paste offsets must be finite');
      const idSeed = command.idSeed!;
      const translateSeg = (segment: CurveSegment): CurveSegment => {
        const dx = command.offsetX;
        const dy = command.offsetY;
        if (segment.type === 'line') {
          return { ...segment, start: { x: segment.start.x + dx, y: segment.start.y + dy }, end: { x: segment.end.x + dx, y: segment.end.y + dy } };
        }
        if (segment.type === 'arc') return { ...segment, center: { x: segment.center.x + dx, y: segment.center.y + dy } };
        return {
          type: 'cubic',
          p0: { x: segment.p0.x + dx, y: segment.p0.y + dy },
          p1: { x: segment.p1.x + dx, y: segment.p1.y + dy },
          p2: { x: segment.p2.x + dx, y: segment.p2.y + dy },
          p3: { x: segment.p3.x + dx, y: segment.p3.y + dy }
        };
      };
      const curves: SketchObject['curves'] = { ...sketch.curves };
      const curveIds = [...sketch.curveIds];
      command.curves.forEach((curve, i) => {
        const id = `${idSeed}_${i}` as ObjectId;
        if (curves[id]) throw new Error(`Curve id already exists in sketch: ${id}`);
        const segment = translateSeg(curve.segment);
        validateSegment(curve.kind, segment);
        const record = { id, kind: curve.kind, closed: curve.closed ?? false, segment } as SketchObject['curves'][string];
        if (curve.wireDiameterMm !== undefined) record.wireDiameterMm = curve.wireDiameterMm;
        curves[id] = record;
        curveIds.push(id);
      });
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [sketch.id]: { ...sketch, curves, curveIds } }
      };
    }
    case 'curve.setVisible': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      const curve = sketch.curves[command.curveId];
      if (!curve) throw new Error(`Unknown curve in sketch: ${command.curveId}`);
      const next = { ...curve };
      if (command.visible) delete next.visible;
      else next.visible = false;
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [sketch.id]: { ...sketch, curves: { ...sketch.curves, [curve.id]: next } } }
      };
    }
    case 'material.batch.add': {
      const id = command.batchId!;
      if (project.materials[id]) throw new Error(`Material id already exists: ${id}`);
      const batch: WireBatch = { ...command.batch, id };
      validateWireBatch(batch);
      return { ...project, modifiedAt: command.at, materials: { ...project.materials, [id]: batch } };
    }
    case 'calibration.add': {
      const id = command.calibrationId!;
      if (project.calibrations[id]) throw new Error(`Calibration id already exists: ${id}`);
      const range = command.calibration.diameterRangeMm;
      if (!Number.isFinite(range.min) || !Number.isFinite(range.max) || range.min <= 0 || range.max <= range.min) {
        throw new Error('Calibration diameter range must be positive with max > min');
      }
      if (!command.calibration.materialFamily.trim()) throw new Error('Calibration materialFamily is required');
      const calibration: CalibrationSet = { ...command.calibration, id };
      return { ...project, modifiedAt: command.at, calibrations: { ...project.calibrations, [id]: calibration } };
    }
    case 'export.add': {
      const id = command.exportId!;
      if (project.exports[id]) throw new Error(`Export id already exists: ${id}`);
      const manifest: ExportManifest = { ...command.manifest, id };
      return {
        ...project,
        modifiedAt: command.at,
        exportIds: [...project.exportIds, id],
        exports: { ...project.exports, [id]: manifest }
      };
    }
    case 'strand.fromSelection': {
      const sketchId = command.sketchId!;
      const sketchFeatureId = command.sketchFeatureId!;
      const strandId = command.strandId!;
      const strandFeatureId = command.strandFeatureId!;
      if (project.objects[sketchId] || project.objects[strandId]) {
        throw new Error('Object id already exists');
      }
      if (project.features[sketchFeatureId] || project.features[strandFeatureId]) {
        throw new Error('Feature id already exists');
      }
      const name = (command.name ?? 'Selection').trim();
      if (!name) throw new Error('Strand name is required');
      if (command.curves.length === 0) throw new Error('strand.fromSelection needs at least one curve');
      if (command.curves.length > 4096) throw new Error('strand.fromSelection is limited to 4096 curves');

      const curveRecords: SketchObject['curves'] = {};
      const curveIds: ObjectId[] = [];
      for (const curve of command.curves) {
        const curveId = curve.curveId!;
        if (curveRecords[curveId]) throw new Error(`Curve id already exists in sketch: ${curveId}`);
        validateSegment(curve.kind, curve.segment);
        curveRecords[curveId] = {
          id: curveId,
          kind: curve.kind,
          closed: curve.closed ?? false,
          segment: curve.segment
        };
        curveIds.push(curveId);
      }

      const strandName = `${name} strand`;
      const sketch: SketchObject = {
        type: 'sketch',
        id: sketchId,
        name,
        curveIds,
        curves: curveRecords,
        confidence: 'Preview'
      };
      const strand: StrandObject = {
        type: 'strand',
        id: strandId,
        name: strandName,
        sketchId,
        confidence: 'Preview'
      };
      const sketchFeature: Feature = {
        id: sketchFeatureId,
        kind: 'sketch',
        name,
        objectId: sketchId,
        confidence: 'Preview',
        calculationConfidence: 'Exact'
      };
      const strandFeature: Feature = {
        id: strandFeatureId,
        kind: 'strand',
        name: strandName,
        objectId: strandId,
        confidence: 'Preview',
        calculationConfidence: 'Exact'
      };
      return {
        ...project,
        modifiedAt: command.at,
        objectIds: [...project.objectIds, sketchId, strandId],
        objects: { ...project.objects, [sketchId]: sketch, [strandId]: strand },
        featureIds: [...project.featureIds, sketchFeatureId, strandFeatureId],
        features: {
          ...project.features,
          [sketchFeatureId]: sketchFeature,
          [strandFeatureId]: strandFeature
        }
      };
    }
    case 'strand.add': {
      const strandId = command.strandId!;
      const featureId = command.featureId!;
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      if (command.materialBatchId && !project.materials[command.materialBatchId]) {
        throw new Error(`Unknown material batch: ${command.materialBatchId}`);
      }
      if (project.objects[strandId]) throw new Error(`Object id already exists: ${strandId}`);
      const name = (command.name ?? `${sketch.name} strand`).trim();
      const strand: StrandObject = {
        type: 'strand',
        id: strandId,
        name,
        sketchId: command.sketchId,
        materialBatchId: command.materialBatchId,
        confidence: 'Preview'
      };
      const feature: Feature = {
        id: featureId,
        kind: 'strand',
        name,
        objectId: strandId,
        confidence: 'Preview',
        calculationConfidence: 'Exact'
      };
      return {
        ...project,
        modifiedAt: command.at,
        objectIds: [...project.objectIds, strandId],
        objects: { ...project.objects, [strandId]: strand },
        featureIds: [...project.featureIds, featureId],
        features: { ...project.features, [featureId]: feature }
      };
    }
    case 'sketch.mirrorX': {
      const source = project.objects[command.sourceSketchId];
      if (!source || source.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sourceSketchId}`);
      const targetId = command.targetSketchId!;
      const featureId = command.featureId!;
      if (project.objects[targetId]) throw new Error(`Object id already exists: ${targetId}`);
      const name = (command.name ?? `${source.name} mirrored`).trim();
      const curves: SketchObject['curves'] = {};
      const curveIds: ObjectId[] = [];
      for (const curveId of source.curveIds) {
        const curve = source.curves[curveId];
        const mirroredId = `crv_${targetId}_${curveId}`;
        curveIds.push(mirroredId);
        curves[mirroredId] = { ...curve, id: mirroredId, segment: mirrorSegmentX(curve.segment) };
      }
      const target: SketchObject = {
        type: 'sketch',
        id: targetId,
        name,
        curveIds,
        curves,
        confidence: 'Preview',
        mirroredFrom: source.id
      };
      const feature: Feature = { id: featureId, kind: 'sketch', name, objectId: targetId, confidence: 'Preview', calculationConfidence: 'Exact' };
      return {
        ...project,
        modifiedAt: command.at,
        objectIds: [...project.objectIds, targetId],
        objects: { ...project.objects, [targetId]: target },
        featureIds: [...project.featureIds, featureId],
        features: { ...project.features, [featureId]: feature }
      };
    }
    case 'jig.generate': {
      const jigId = command.jigId!;
      const featureId = command.featureId!;
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      if (project.jigs[jigId]) throw new Error(`Jig id already exists: ${jigId}`);
      const options = {
        ...DEFAULT_JIG_OPTIONS,
        marginMm: command.marginMm ?? DEFAULT_JIG_OPTIONS.marginMm,
        pegSpacingMm: command.pegSpacingMm ?? DEFAULT_JIG_OPTIONS.pegSpacingMm
      };
      if (options.marginMm <= 0 || options.pegSpacingMm <= options.pegDiameterMm) {
        throw new Error('Jig margin must be positive and peg spacing must exceed peg diameter');
      }
      // E25: the v2 generator reads the design — the named sections, the
      // bends, the wraps and the parts — instead of sampling the curves.
      if (command.mode === 'v2') {
        const v2Options: JigV2Options = {
          ...DEFAULT_JIG_V2_OPTIONS,
          wireDiameterMm: command.wireDiameterMm ?? DEFAULT_JIG_V2_OPTIONS.wireDiameterMm,
          minBendRadiusMm: command.minBendRadiusMm ?? DEFAULT_JIG_V2_OPTIONS.minBendRadiusMm,
          boardMaterial: command.boardMaterial ?? DEFAULT_JIG_V2_OPTIONS.boardMaterial
        };
        if (v2Options.wireDiameterMm <= 0 || v2Options.minBendRadiusMm <= 0) {
          throw new Error('Jig wire diameter and minimum bend radius must be positive');
        }
        const generated = generateJigV2(project, jigId, v2Options, command.sketchId);
        const jig: JigBoard = {
          type: 'jigBoard',
          id: jigId,
          name: (command.name ?? `${sketch.name} jig`).trim(),
          boardThicknessMm: v2Options.boardThicknessMm,
          pegDiameterMm: v2Options.defaultPegDiameterMm,
          widthMm: generated.widthMm,
          heightMm: generated.heightMm,
          pegIds: generated.pegs.map((peg) => peg.id),
          pegs: Object.fromEntries(generated.pegs.map((peg) => [peg.id, peg])),
          operations: generated.operations,
          benchSteps: generated.benchSteps,
          boardMaterial: generated.layout.material,
          generator: 'v2',
          warnings: generated.warnings,
          // E28: the drill coordinates of the sheet, so the printable jig
          // sheet drills the holes where the plan says.
          boardPlacements: generated.layout.placements.map((placement) => ({
            pegId: placement.pegId,
            xMm: placement.xMm,
            yMm: placement.yMm,
            diameterMm: placement.diameterMm
          })),
          confidence: 'Preview'
        };
        const feature: Feature = { id: featureId, kind: 'jig', name: jig.name, objectId: jigId, confidence: 'Preview' };
        return {
          ...project,
          modifiedAt: command.at,
          jigs: { ...project.jigs, [jigId]: jig },
          featureIds: [...project.featureIds, featureId],
          features: { ...project.features, [featureId]: feature }
        };
      }
      const generated = generateJigFromSketch(sketch, jigId, options);
      const jig: JigBoard = {
        type: 'jigBoard',
        id: jigId,
        name: (command.name ?? `${sketch.name} jig`).trim(),
        boardThicknessMm: options.boardThicknessMm,
        pegDiameterMm: options.pegDiameterMm,
        widthMm: generated.widthMm,
        heightMm: generated.heightMm,
        pegIds: generated.pegs.map((p) => p.id),
        pegs: Object.fromEntries(generated.pegs.map((p) => [p.id, p])),
        operations: generated.operations,
        confidence: 'Preview'
      };
      const feature: Feature = { id: featureId, kind: 'jig', name: jig.name, objectId: jigId, confidence: 'Preview' };
      return {
        ...project,
        modifiedAt: command.at,
        jigs: { ...project.jigs, [jigId]: jig },
        featureIds: [...project.featureIds, featureId],
        features: { ...project.features, [featureId]: feature }
      };
    }
    case 'product.generate': {
      const sketchId = command.sketchId!;
      const strandId = command.strandId!;
      const sketchFeatureId = command.sketchFeatureId!;
      const strandFeatureId = command.strandFeatureId!;
      if (project.objects[sketchId]) throw new Error(`Object id already exists: ${sketchId}`);
      if (project.objects[strandId]) throw new Error(`Object id already exists: ${strandId}`);
      if (command.materialBatchId && !project.materials[command.materialBatchId]) throw new Error(`Unknown material batch: ${command.materialBatchId}`);
      const spec = generateProductSpec(command.kind, command.params, command.name);
      const curves: SketchObject['curves'] = {};
      const curveIds: ObjectId[] = [];
      spec.curves.forEach((curveSpec, index) => {
        const curveId = `crv_${sketchId}_${index + 1}`;
        curveIds.push(curveId);
        curves[curveId] = { id: curveId, kind: curveSpec.kind, closed: curveSpec.closed, segment: curveSpec.segment };
      });
      const sketch: SketchObject = { type: 'sketch', id: sketchId, name: spec.name, curveIds, curves, confidence: 'Preview' };
      const strand: StrandObject = { type: 'strand', id: strandId, name: `${spec.name} strand`, sketchId, materialBatchId: command.materialBatchId, confidence: 'Preview' };
      const sketchFeature: Feature = { id: sketchFeatureId, kind: 'sketch', name: spec.name, objectId: sketchId, confidence: 'Preview', calculationConfidence: 'Exact' };
      const strandFeature: Feature = { id: strandFeatureId, kind: 'strand', name: strand.name, objectId: strandId, confidence: 'Preview', calculationConfidence: 'Exact' };
      let next: Project = {
        ...project,
        modifiedAt: command.at,
        objectIds: [...project.objectIds, sketchId, strandId],
        objects: { ...project.objects, [sketchId]: sketch, [strandId]: strand },
        featureIds: [...project.featureIds, sketchFeatureId, strandFeatureId],
        features: { ...project.features, [sketchFeatureId]: sketchFeature, [strandFeatureId]: strandFeature }
      };
      if (command.jig) {
        const jigId = command.jigId!;
        const jigFeatureId = command.jigFeatureId!;
        if (next.jigs[jigId]) throw new Error(`Jig id already exists: ${jigId}`);
        const generated = generateJigFromSketch(sketch, jigId, DEFAULT_JIG_OPTIONS);
        const jig: JigBoard = {
          type: 'jigBoard',
          id: jigId,
          name: `${spec.name} jig`,
          boardThicknessMm: DEFAULT_JIG_OPTIONS.boardThicknessMm,
          pegDiameterMm: DEFAULT_JIG_OPTIONS.pegDiameterMm,
          widthMm: generated.widthMm,
          heightMm: generated.heightMm,
          pegIds: generated.pegs.map((p) => p.id),
          pegs: Object.fromEntries(generated.pegs.map((p) => [p.id, p])),
          operations: generated.operations,
          confidence: 'Preview'
        };
        const jigFeature: Feature = { id: jigFeatureId, kind: 'jig', name: jig.name, objectId: jigId, confidence: 'Preview' };
        next = {
          ...next,
          jigs: { ...next.jigs, [jigId]: jig },
          featureIds: [...next.featureIds, jigFeatureId],
          features: { ...next.features, [jigFeatureId]: jigFeature }
        };
      }
      return next;
    }
    case 'weave.generate': {
      const weaveId = command.weaveId!;
      const featureId = command.featureId!;
      if (project.objects[weaveId]) throw new Error(`Object id already exists: ${weaveId}`);
      if (command.version === 2) {
        const source = weaveSourceFromCommand(command);
        const technique = command.technique ?? 'weave';
        const params: WeaveRecipeParams = {
          widthMm: command.widthMm,
          heightMm: command.heightMm,
          endCount: command.warpCount,
          pickCount: command.weftCount,
          baseWireMm: command.baseWireMm ?? command.wireDiameterMm,
          weaveWireMm: command.weaveWireMm ?? command.wireDiameterMm,
          bendFactor: command.bendFactor ?? 2,
          clearanceMm: command.clearanceMm ?? 0.05,
          tailMm: command.tailMm ?? 5,
          allowBow: command.allowBow ?? true,
          cylinderRadiusMm: command.cylinderRadiusMm ?? null
        };
        if (technique !== 'weave') {
          params.technique = technique;
          if (technique === 'cord') {
            params.strandCount = command.strandCount ?? CORD_DEFAULTS.strandCount;
            params.strandWireMm = command.strandWireMm ?? command.wireDiameterMm;
            params.coreWireMm = command.coreWireMm ?? CORD_DEFAULTS.coreWireMm;
            params.layLengthMm = command.layLengthMm ?? CORD_DEFAULTS.layLengthMm;
            params.lengthMm = command.lengthMm ?? CORD_DEFAULTS.lengthMm;
            params.layDirection = command.layDirection ?? CORD_DEFAULTS.layDirection;
            params.tailMm = command.tailMm ?? CORD_DEFAULTS.tailMm;
          }
          if (technique === 'whip') {
            params.coreWireMm = command.coreWireMm ?? WHIP_DEFAULTS.coreWireMm;
            params.whipWireMm = command.whipWireMm ?? command.wireDiameterMm;
            params.pitchMm = command.pitchMm ?? WHIP_DEFAULTS.pitchMm;
            params.turns = command.turns ?? WHIP_DEFAULTS.turns;
            params.coreTailMm = command.coreTailMm ?? WHIP_DEFAULTS.coreTailMm;
            params.lengthMm = command.lengthMm ?? (command.turns ?? WHIP_DEFAULTS.turns) * (command.pitchMm ?? WHIP_DEFAULTS.pitchMm);
            params.tailMm = command.tailMm ?? WHIP_DEFAULTS.tailMm;
          }
          if (technique === 'shape') {
            params.shapeMode = command.shapeMode ?? SHAPE_DEFAULTS.shapeMode;
            params.stackPitchMm = command.stackPitchMm;
            params.nestStepMm = command.nestStepMm;
            params.followSketch = command.followSketch ?? SHAPE_DEFAULTS.followSketch;
            // A new-format command carries its layout and v2 semantics. An
            // envelope written before fill mode omitted both; replaying it must
            // leave the recipe layout/semantics untouched so the pre-M5 legacy
            // outline v1 solver runs and the replayed recipe still matches the
            // saved document. Adding `layout: 'outline'` or a v2 key here would
            // change the replayed recipe and make old documents fail to load.
            if (command.layout !== undefined) {
              params.layout = command.layout;
              params.shapeSemanticsVersion = 2;
            }
            params.outline = resolveShapeOutline(project, {
              outline: command.outline,
              sketchId: command.sketchId,
              curveIds: command.curveIds
            });
          }
        }
        validateRecipeParams(params);
        // E28: the weaving goes through the provider contract. The core does
        // not call the solver itself — the fork can take the algorithm over.
        const { object: weave } = technique === 'shape'
          ? { object: buildShapeWeave(params, {
              name: command.name ?? defaultWeaveName(technique, params),
              weaveId,
              pattern: command.pattern,
              source
            }) }
          : resolveWeaveProvider({ version: 2, technique, weaveId }).generate({
              weaveId,
              name: command.name ?? defaultWeaveName(technique, params),
              version: 2,
              technique,
              source,
              params
            });
        if (technique === 'shape') assertSmartWeaveValid(weave);
        const feature: Feature = { id: featureId, kind: 'weave', name: weave.name, objectId: weaveId, confidence: 'Preview', calculationConfidence: 'Exact' };
        return {
          ...project,
          modifiedAt: command.at,
          objectIds: [...project.objectIds, weaveId],
          objects: { ...project.objects, [weaveId]: weave },
          featureIds: [...project.featureIds, featureId],
          features: { ...project.features, [featureId]: feature }
        };
      }
      // The first generator — the flat panel — goes through the provider too.
      const provider = resolveWeaveProvider({ version: 1, technique: 'weave', weaveId });
      const { object: weave } = provider.generate({
        weaveId,
        name: command.name ?? `Weave ${command.widthMm}x${command.heightMm} mm`,
        version: 1,
        technique: 'weave',
        panel: {
          widthMm: command.widthMm,
          heightMm: command.heightMm,
          warpCount: command.warpCount,
          weftCount: command.weftCount,
          wireDiameterMm: command.wireDiameterMm,
          pattern: command.pattern as 'plain' | 'twill2'
        }
      });
      const feature: Feature = { id: featureId, kind: 'weave', name: weave.name, objectId: weaveId, confidence: 'Preview', calculationConfidence: 'Exact' };
      return {
        ...project,
        modifiedAt: command.at,
        objectIds: [...project.objectIds, weaveId],
        objects: { ...project.objects, [weaveId]: weave },
        featureIds: [...project.featureIds, featureId],
        features: { ...project.features, [featureId]: feature }
      };
    }
    case 'weave.convert': {
      const source = project.objects[command.sourceSketchId];
      if (!source || source.type !== 'sketch' || source.weaveOwner) throw new Error(`Unknown top-level sketch: ${command.sourceSketchId}`);
      const weaveId = command.weaveId!;
      const featureId = command.featureId!;
      const sketchId = command.sketchId!;
      if (project.objects[weaveId] || project.objects[sketchId]) throw new Error('A woven object or embedded sketch id already exists');
      const duplicateCurveId = command.curveIds.find((id, index) => command.curveIds.indexOf(id) !== index);
      if (duplicateCurveId) throw new Error(`Duplicate curve id in conversion selection: ${duplicateCurveId}`);
      const selected = new Set(command.curveIds);
      const curves = source.curveIds.filter((id) => selected.has(id)).map((id) => ({ id, segment: source.curves[id].segment }));
      if (curves.length !== selected.size) throw new Error('The conversion selection contains curves from another sketch');
      const canonical = canonicalizeOutlineCurves(curves, { toleranceMm: project.tolerances.modellingMm, sketchId: sketchId });
      if (Object.values(project.objects).some((object) => object.type === 'strand' && object.sketchId === source.id)) {
        throw new Error('Detach strands from this sketch before converting its curves into a woven object');
      }
      const touchesSelection = Object.values(project.relations).some((relation) =>
        [relation.driver, relation.target].some((ref) => ref.kind === 'curve' && (selected.has(ref.id) || ref.sketchId === source.id))
      );
      if (touchesSelection) throw new Error('Remove relations involving these curves before converting them into a woven object');

      const embeddedCurves: SketchObject['curves'] = {};
      for (const curve of canonical.curves) {
        const original = source.curves[curve.id];
        embeddedCurves[curve.id] = { ...original, kind: curve.segment.type, segment: curve.segment };
      }
      const master: EmbeddedWeaveSketch = {
        sketchId,
        curveIds: canonical.curveIds,
        closed: true,
        warp: [],
        seamCurveId: canonical.seamCurveId,
        seamEnd: canonical.seamEnd,
        winding: canonical.winding
      };
      const embedded: SketchObject = {
        type: 'sketch',
        id: sketchId,
        name: `${command.name?.trim() || 'Woven object'} master sketch`,
        curveIds: canonical.curveIds,
        curves: embeddedCurves,
        confidence: 'Preview',
        weaveOwner: { weaveId, target: 'master' }
      };
      const sketchContents = { version: 1 as const, master, baseWires: {} };
      const params: WeaveRecipeParams = {
        widthMm: 0,
        heightMm: 0,
        endCount: command.warpCount,
        pickCount: command.weftCount,
        baseWireMm: command.baseWireMm ?? command.wireDiameterMm,
        weaveWireMm: command.weaveWireMm ?? command.wireDiameterMm,
        bendFactor: command.bendFactor ?? 2,
        clearanceMm: command.clearanceMm ?? 0.05,
        tailMm: command.tailMm ?? 5,
        allowBow: true,
        cylinderRadiusMm: null,
        technique: 'shape',
        shapeMode: command.shapeMode ?? SHAPE_DEFAULTS.shapeMode,
        stackPitchMm: command.stackPitchMm,
        nestStepMm: command.nestStepMm,
        // Pre-M5 convert envelopes omitted `layout`; keeping it omitted (with
        // v2 semantics) replays the old outline recipe exactly. New-format
        // convert commands carry the layout explicitly and fill is derived.
        ...(command.layout !== undefined ? { layout: command.layout } : {}),
        outline: { ...canonical.outline, sketchId, curveIds: canonical.curveIds },
        shapeSemanticsVersion: 2
      };
      validateRecipeParams(params);
      const pattern = findPattern(command.pattern);
      if (!pattern) throw new Error(`Unknown weave pattern: ${command.pattern}`);
      const generated = buildShapeWeave(params, {
        name: command.name?.trim() || 'Woven object',
        weaveId,
        pattern: command.pattern,
        source: { kind: 'library', patternId: pattern.id }
      });
      const weave: WeaveObject = { ...generated, sketchContents };
      assertSmartWeaveValid(weave);

      const objects = { ...project.objects, [sketchId]: embedded };
      const removed = new Set<ObjectId>();
      const remainingIds = source.curveIds.filter((id) => !selected.has(id));
      if (remainingIds.length === 0) {
        delete objects[source.id];
        removed.add(source.id);
      } else {
        const remainingCurves = { ...source.curves };
        selected.forEach((id) => delete remainingCurves[id]);
        objects[source.id] = { ...source, curveIds: remainingIds, curves: remainingCurves };
      }
      for (const object of Object.values(project.objects)) {
        if (!isGroupObject(object)) continue;
        const memberIds = object.memberIds.filter((id) => !selected.has(id));
        const updated: GroupObject = { ...object, memberIds };
        if (memberIds.length === 0 && object.childGroupIds.length === 0) {
          delete objects[object.id];
          removed.add(object.id);
        } else {
          objects[object.id] = updated;
        }
      }
      objects[weaveId] = weave;
      const feature: Feature = {
        id: featureId,
        kind: 'weave',
        name: weave.name,
        objectId: weaveId,
        confidence: 'Preview',
        calculationConfidence: 'Exact'
      };
      const features = { ...project.features, [featureId]: feature };
      for (const id of Object.keys(features)) {
        if (removed.has(features[id].objectId)) delete features[id];
      }
      return {
        ...project,
        modifiedAt: command.at,
        objectIds: [...project.objectIds.filter((id) => !removed.has(id)), weaveId],
        objects,
        featureIds: [...project.featureIds.filter((id) => features[id]), featureId],
        features
      };
    }
    case 'weave.setSketchWarp': {
      const object = requireWeave(project, command.weaveId);
      const target = embeddedTarget(object, command.baseKey);
      const updatedTarget = { ...target, warp: command.warp.map((operation) => ({ ...operation })) };
      const contents = object.sketchContents!;
      const sketchContents = command.baseKey
        ? { ...contents, baseWires: { ...contents.baseWires, [command.baseKey]: updatedTarget } }
        : { ...contents, master: updatedTarget };
      const current = { ...object, sketchContents };
      const weave = rebuildSmartWeave(project, current, recipeFor(current), current.overrides ?? emptyOverrides());
      return { ...project, modifiedAt: command.at, objects: { ...project.objects, [weave.id]: weave } };
    }
    case 'weave.createBaseSketch': {
      const object = requireWeave(project, command.weaveId);
      const contents = object.sketchContents;
      if (!contents) throw new Error('This weave has no embedded master sketch');
      if (contents.baseWires[command.baseKey]) throw new Error(`${command.baseKey} already has an independent sketch`);
      if (!/^base:\d+$/.test(command.baseKey)) throw new Error('A base sketch needs a stable base:<end> key');
      const recipe = recipeFor(object);
      const overrides = object.overrides ?? emptyOverrides();
      const ref = strandKeyMap(recipe, overrides).get(command.baseKey);
      if (!ref || ref.role !== 'base') throw new Error(`Unknown active base wire: ${command.baseKey}`);
      const strand = object.strands?.find((entry) => entry.role === 'base' && entry.index === ref.index);
      if (!strand) throw new Error(`No solved geometry for ${command.baseKey}`);
      const sketchId = command.sketchId!;
      if (project.objects[sketchId]) throw new Error(`Object id already exists: ${sketchId}`);
      const captured = sketchFromBasePath(object.id, command.baseKey, sketchId, strand.path);
      const sketchContents = { ...contents, baseWires: { ...contents.baseWires, [command.baseKey]: captured.target } };
      const current = { ...object, sketchContents };
      const nextOverrides: WeaveOverrides = {
        ...overrides,
        strandEdits: (overrides.strandEdits ?? []).filter((edit) => edit.strandKey !== command.baseKey)
      };
      const withSketch = { ...project, objects: { ...project.objects, [sketchId]: captured.sketch } };
      const weave = rebuildSmartWeave(withSketch, current, recipe, nextOverrides);
      return { ...withSketch, modifiedAt: command.at, objects: { ...withSketch.objects, [weave.id]: weave } };
    }
    case 'weave.resetBaseSketch': {
      const object = requireWeave(project, command.weaveId);
      const target = embeddedTarget(object, command.baseKey);
      const contents = object.sketchContents!;
      const baseWires = { ...contents.baseWires };
      delete baseWires[command.baseKey];
      const current = { ...object, sketchContents: { ...contents, baseWires } };
      const objects = { ...project.objects };
      delete objects[target.sketchId];
      const overrides = object.overrides ?? emptyOverrides();
      const wirePaths = { ...(overrides.wirePaths ?? {}) };
      delete wirePaths[command.baseKey];
      const nextProject = { ...project, objects };
      const weave = rebuildSmartWeave(nextProject, current, recipeFor(current), { ...overrides, wirePaths });
      return { ...nextProject, modifiedAt: command.at, objects: { ...objects, [weave.id]: weave } };
    }
    case 'weave.setParam': {
      const object = requireWeave(project, command.weaveId);
      const current = recipeFor(object);
      const params: WeaveRecipeParams = { ...current.params, ...command.changes };
      // Switching the technique brings its own defaults with it.
      const technique = params.technique ?? 'weave';
      if (technique !== (current.params.technique ?? 'weave')) {
        Object.assign(params, techniqueDefaults(technique));
      }
      // A shape weave that follows its sketch reads the shape again before it
      // is rebuilt, so the piece keeps up with the drawing.
      if (technique === 'shape' && params.followSketch) {
        params.outline = followSketchOutline(project, params.outline ?? current.params.outline);
      }
      validateRecipeParams(params);
      const source = command.source ?? current.source;
      const recipe = buildRecipe(source, params);
      const overrides = object.overrides ?? emptyOverrides();
      const weave = rebuildSmartWeave(project, object, recipe, overrides);
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [object.id]: weave }
      };
    }
    case 'weave.setOverride': {
      const object = requireWeave(project, command.weaveId);
      const recipe = recipeFor(object);
      const overrides = applyOverridePatch(object.overrides ?? emptyOverrides(), command.patch);
      const weave = rebuildSmartWeave(project, object, recipe, overrides);
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [object.id]: weave }
      };
    }
    case 'weave.resolve': {
      const object = requireWeave(project, command.weaveId);
      const recipe = recipeFor(object);
      const overrides = command.clearOverrides ? emptyOverrides() : (object.overrides ?? emptyOverrides());
      const weave = rebuildSmartWeave(project, object, recipe, overrides);
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [object.id]: weave }
      };
    }
    case 'weave.setMaterialBatch': {
      const object = requireWeave(project, command.weaveId);
      const materialBatchId = command.materialBatchId;
      if (materialBatchId && !project.materials[materialBatchId]) {
        throw new Error(`Unknown material batch: ${materialBatchId}`);
      }
      const recipe = recipeFor(object);
      const overrides = object.overrides ?? emptyOverrides();
      const weave = buildWeaveV2(object, recipe, overrides, materialBatchId);
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [object.id]: weave }
      };
    }
    case 'weave.setPlacement': {
      const object = requireWeave(project, command.weaveId);
      const current = object.placement;
      const axis = (next: number | undefined, fallback: number | undefined): number => {
        if (next === undefined) return fallback ?? 0;
        if (!Number.isFinite(next)) throw new Error('A weave placement needs finite numbers');
        return next;
      };
      // Without a placement the panel stays where it was solved; a placement
      // says where the centre of the panel stands in the parent scene.
      const positionMm = command.reset
        ? undefined
        : {
            x: axis(command.positionMm?.x, current?.positionMm.x),
            y: axis(command.positionMm?.y, current?.positionMm.y),
            z: axis(command.positionMm?.z, current?.positionMm.z)
          };
      const rotationDeg = command.reset
        ? undefined
        : {
            x: axis(command.rotationDeg?.x, current?.rotationDeg.x),
            y: axis(command.rotationDeg?.y, current?.rotationDeg.y),
            z: axis(command.rotationDeg?.z, current?.rotationDeg.z)
          };
      const objects = { ...project.objects };
      if (!positionMm || !rotationDeg) {
        const { placement: _dropped, ...rest } = object;
        objects[object.id] = rest as WeaveObject;
      } else {
        objects[object.id] = { ...object, placement: { positionMm, rotationDeg } };
      }
      return {
        ...project,
        modifiedAt: command.at,
        objects
      };
    }
    case 'weave.remove': {
      const object = requireWeave(project, command.weaveId);
      const objects = { ...project.objects };
      delete objects[command.weaveId];
      if (object.sketchContents) {
        delete objects[object.sketchContents.master.sketchId];
        for (const target of Object.values(object.sketchContents.baseWires)) delete objects[target.sketchId];
      }
      const features = { ...project.features };
      const featureIds = project.featureIds.filter((id) => {
        const feature = features[id];
        if (feature && feature.objectId === object.id) {
          delete features[id];
          return false;
        }
        return true;
      });
      return {
        ...project,
        modifiedAt: command.at,
        objectIds: project.objectIds.filter((id) => id !== object.id),
        objects,
        featureIds,
        features
      };
    }
    case 'fixture.add': {
      const id = command.fixtureId!;
      if (project.fixtures[id]) throw new Error(`Fixture id already exists: ${id}`);
      const fixture: CalibrationFixture = { ...command.fixture, id };
      if (!fixture.name.trim()) throw new Error('Fixture name is required');
      return { ...project, modifiedAt: command.at, fixtures: { ...project.fixtures, [id]: fixture } };
    }
    case 'calibration.measurement.add': {
      const id = command.measurementId!;
      if (project.measurements[id]) throw new Error(`Measurement id already exists: ${id}`);
      if (!project.materials[command.measurement.materialBatchId]) throw new Error(`Unknown material batch: ${command.measurement.materialBatchId}`);
      if (!project.fixtures[command.measurement.fixtureId]) throw new Error(`Unknown fixture: ${command.measurement.fixtureId}`);
      if (command.measurement.calibrationSetId && !project.calibrations[command.measurement.calibrationSetId]) {
        throw new Error(`Unknown calibration set: ${command.measurement.calibrationSetId}`);
      }
      const measurement: CalibrationMeasurement = { ...command.measurement, id, createdAt: command.measurement.createdAt || command.at };
      return { ...project, modifiedAt: command.at, measurements: { ...project.measurements, [id]: measurement } };
    }
    case 'calibration.measurement.setValidity': {
      const measurement = project.measurements[command.measurementId];
      if (!measurement) throw new Error(`Unknown measurement: ${command.measurementId}`);
      const updated: CalibrationMeasurement = { ...measurement, valid: command.valid, rejectionReason: command.valid ? undefined : command.rejectionReason };
      return { ...project, modifiedAt: command.at, measurements: { ...project.measurements, [command.measurementId]: updated } };
    }
    case 'physicalTest.specimen.add': {
      const id = command.specimenId!;
      if (project.specimens[id]) throw new Error(`Specimen id already exists: ${id}`);
      if (!project.materials[command.specimen.materialBatchId]) throw new Error(`Unknown material batch: ${command.specimen.materialBatchId}`);
      if (command.specimen.strandId && (!project.objects[command.specimen.strandId] || project.objects[command.specimen.strandId]?.type !== 'strand')) {
        throw new Error(`Unknown strand: ${command.specimen.strandId}`);
      }
      const specimen: PhysicalTestSpecimen = {
        ...command.specimen,
        expected: command.specimen.expected ?? expectedForSpecimen(project, command.specimen),
        id,
        createdAt: command.specimen.createdAt || command.at
      };
      return { ...project, modifiedAt: command.at, specimens: { ...project.specimens, [id]: specimen } };
    }
    case 'physicalTest.result.record': {
      const id = command.resultId!;
      const specimen = project.specimens[command.specimenId];
      if (!specimen) throw new Error(`Unknown specimen: ${command.specimenId}`);
      if (project.testResults[id]) throw new Error(`Test result id already exists: ${id}`);
      const expected = specimen.expected?.value;
      const error = expected !== undefined ? command.measuredValue - expected : undefined;
      const withinTolerance = error !== undefined ? Math.abs(error) <= project.tolerances.fabricationMm : undefined;
      // Without an explicit decision the bench decides: a result inside the
      // fabrication tolerance is accepted, anything else is not.
      const accepted = command.accepted ?? withinTolerance === true;
      if (accepted && withinTolerance === false) {
        throw new Error(`Cannot accept result outside fabrication tolerance: error ${error} mm > ${project.tolerances.fabricationMm} mm`);
      }
      const result: PhysicalTestResult = {
        id,
        specimenId: command.specimenId,
        measuredValue: command.measuredValue,
        unit: command.unit,
        expectedValue: expected,
        error,
        withinTolerance,
        accepted,
        reason: command.reason,
        recordedAt: command.at
      };
      return { ...project, modifiedAt: command.at, testResults: { ...project.testResults, [id]: result } };
    }
    case 'feature.setReleaseLabel': {
      assertCanSetReleaseLabel(project, command.featureId, command.label);
      const feature = project.features[command.featureId];
      return { ...project, modifiedAt: command.at, features: { ...project.features, [command.featureId]: { ...feature, confidence: command.label } } };
    }
    case 'component.add': {
      const componentId = command.componentId!;
      const featureId = command.featureId!;
      if (project.objects[componentId]) throw new Error(`Object id already exists: ${componentId}`);
      if (project.features[featureId]) throw new Error(`Feature id already exists: ${featureId}`);
      const component = buildComponent(componentId, command.spec);
      validateComponent(component);
      const feature: Feature = {
        id: featureId,
        kind: component.type,
        name: component.name,
        objectId: componentId,
        confidence: 'Preview',
        calculationConfidence: 'Exact'
      };
      return {
        ...project,
        modifiedAt: command.at,
        objectIds: [...project.objectIds, componentId],
        objects: { ...project.objects, [componentId]: component },
        featureIds: [...project.featureIds, featureId],
        features: { ...project.features, [featureId]: feature }
      };
    }
    case 'component.update': {
      const component = project.objects[command.componentId];
      if (!component || !isComponentObject(component)) {
        throw new Error(`Unknown component: ${command.componentId}`);
      }
      if (command.changes.kind !== component.type) {
        throw new Error(`Component ${command.componentId} is a ${component.type}, not a ${command.changes.kind}`);
      }
      const updated = applyComponentUpdate(component, command.changes);
      validateComponent(updated);
      const features = { ...project.features };
      for (const feature of Object.values(features)) {
        if (feature.objectId === command.componentId) features[feature.id] = { ...feature, name: updated.name };
      }
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [command.componentId]: updated },
        features
      };
    }
    case 'component.remove': {
      const component = project.objects[command.componentId];
      if (!component || !isComponentObject(component)) {
        throw new Error(`Unknown component: ${command.componentId}`);
      }
      const objects = { ...project.objects };
      delete objects[command.componentId];
      // A group that held the removed component loses the member.
      Object.assign(objects, groupsWithoutMember(project, command.componentId));
      const features = { ...project.features };
      const featureIds = project.featureIds.filter((id) => {
        const feature = features[id];
        if (feature && feature.objectId === command.componentId) {
          delete features[id];
          return false;
        }
        return true;
      });
      return {
        ...project,
        modifiedAt: command.at,
        // A relation that drives or is driven by the removed component goes with it.
        relations: relationsWithoutEntity(project, command.componentId),
        objectIds: project.objectIds.filter((id) => id !== command.componentId),
        objects,
        featureIds,
        features
      };
    }
    case 'component.setOutline': {
      const component = project.objects[command.componentId];
      if (!component || !isComponentObject(component)) {
        throw new Error(`Unknown component: ${command.componentId}`);
      }
      const curves = command.curves.map((curve, index) => ({
        id: curve.id || `cmp_outline_curve_${index}`,
        segment: curve.segment
      }));
      const outline = { id: command.outlineId!, curves };
      const updated: ComponentObject = { ...component, outline };
      validateComponent(updated);
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [command.componentId]: updated }
      };
    }
    case 'component.trace': {
      const component = project.objects[command.componentId];
      if (!component || !isComponentObject(component)) {
        throw new Error(`Unknown component: ${command.componentId}`);
      }
      let points: { x: number; y: number }[];
      if (command.source.kind === 'points') {
        points = command.source.points;
      } else {
        const sketchId = command.sketchId;
        if (!sketchId) throw new Error('component.trace needs the sketch of the traced curve');
        const sketch = project.objects[sketchId];
        if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${sketchId}`);
        const record = sketch.curves[command.source.curveId];
        if (!record) throw new Error(`Unknown curve in sketch: ${command.source.curveId}`);
        points = pointsFromSegment(record.segment, 96);
      }
      const curves = outlineFromPoints(points, {
        thresholdMm: command.thresholdMm,
        toleranceMm: command.toleranceMm
      });
      const outline = { id: `cmp_outline_${command.componentId}`, curves };
      const updated: ComponentObject = { ...component, outline };
      validateComponent(updated);
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [command.componentId]: updated }
      };
    }
    case 'group.add': {
      const groupId = command.groupId!;
      const featureId = command.featureId!;
      if (project.objects[groupId]) throw new Error(`Object id already exists: ${groupId}`);
      if (project.features[featureId]) throw new Error(`Feature id already exists: ${featureId}`);
      const memberIds = [...new Set(command.memberIds ?? [])];
      assertGroupMembersExist(project, memberIds);
      const group: GroupObject = {
        type: 'group',
        id: groupId,
        name: command.name.trim(),
        memberIds,
        childGroupIds: [],
        confidence: 'Preview'
      };
      validateGroup(group, project);
      const feature: Feature = {
        id: featureId,
        kind: 'group',
        name: group.name,
        objectId: groupId,
        confidence: 'Preview'
      };
      return {
        ...project,
        modifiedAt: command.at,
        objectIds: [...project.objectIds, groupId],
        objects: { ...project.objects, [groupId]: group },
        featureIds: [...project.featureIds, featureId],
        features: { ...project.features, [featureId]: feature }
      };
    }
    case 'group.addMembers': {
      const group = findGroup(project, command.groupId);
      if (command.memberIds.length === 0) throw new Error('group.addMembers needs at least one member');
      assertGroupMembersExist(project, command.memberIds);
      const duplicates = command.memberIds.filter((id) => group.memberIds.includes(id));
      if (duplicates.length > 0) {
        throw new Error(`Already a member of ${group.name}: ${duplicates.join(', ')}`);
      }
      const updated: GroupObject = { ...group, memberIds: [...group.memberIds, ...command.memberIds] };
      validateGroup(updated, project);
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [group.id]: updated }
      };
    }
    case 'group.removeMembers': {
      const group = findGroup(project, command.groupId);
      const removed = new Set(command.memberIds);
      const updated: GroupObject = {
        ...group,
        memberIds: group.memberIds.filter((id) => !removed.has(id))
      };
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [group.id]: updated }
      };
    }
    case 'group.rename': {
      const group = findGroup(project, command.groupId);
      const name = command.name.trim();
      if (!name) throw new Error('A group needs a name');
      const updated: GroupObject = { ...group, name };
      const features = { ...project.features };
      for (const feature of Object.values(features)) {
        if (feature.objectId === group.id) features[feature.id] = { ...feature, name };
      }
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [group.id]: updated },
        features
      };
    }
    case 'group.setVisible': {
      const group = findGroup(project, command.groupId);
      const updated: GroupObject = { ...group, visible: command.visible ? undefined : false };
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [group.id]: updated }
      };
    }
    case 'group.setLocked': {
      const group = findGroup(project, command.groupId);
      const updated: GroupObject = { ...group, locked: command.locked ? true : undefined };
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...project.objects, [group.id]: updated }
      };
    }
    case 'group.delete': {
      const group = findGroup(project, command.groupId);
      const objects = { ...project.objects };
      delete objects[group.id];
      // The members stay in the document — only the grouping goes.
      for (const object of Object.values(objects)) {
        if (isGroupObject(object) && object.childGroupIds.includes(group.id)) {
          objects[object.id] = { ...object, childGroupIds: object.childGroupIds.filter((id) => id !== group.id) };
        }
      }
      const features = { ...project.features };
      const featureIds = project.featureIds.filter((id) => {
        const feature = features[id];
        if (feature && feature.objectId === group.id) {
          delete features[id];
          return false;
        }
        return true;
      });
      return {
        ...project,
        modifiedAt: command.at,
        objects,
        objectIds: project.objectIds.filter((id) => id !== group.id),
        featureIds,
        features
      };
    }
    case 'group.transform': {
      const group = findGroup(project, command.groupId);
      const [a, b, c, d, tx, ty] = command.matrix;
      if (![a, b, c, d, tx, ty].every(Number.isFinite)) throw new Error('group.transform matrix must be finite');
      const m: Affine = { a, b, c, d, tx, ty };
      if (Math.abs(affineDet(m)) < 1e-12) throw new Error('group.transform matrix is singular');
      const idSeed = command.idSeed ?? 'grp';
      const members = groupMemberRefs(project, group);
      const curveIds = members
        .filter((member): member is Extract<typeof member, { kind: 'curve' }> => member.kind === 'curve')
        .map((member) => member.id);
      const componentIds = members
        .filter((member): member is Extract<typeof member, { kind: 'object' }> => member.kind === 'object')
        .filter((member) => isComponentObject(member.object))
        .map((member) => member.id);

      let objects = { ...project.objects };
      const addedCurveIds: ObjectId[] = [];
      const bySketch = new Map<ObjectId, ObjectId[]>();
      for (const curveId of curveIds) {
        const sketchId = findSketchIdOfCurve(project, curveId);
        if (!sketchId) continue;
        bySketch.set(sketchId, [...(bySketch.get(sketchId) ?? []), curveId]);
      }
      for (const [sketchId, ids] of bySketch) {
        const sketch = objects[sketchId];
        if (!sketch || sketch.type !== 'sketch') continue;
        const result = transformSketchCurves(sketch, ids, m, `${idSeed}_${sketchId}`);
        objects = { ...objects, [sketchId]: result.sketch };
        addedCurveIds.push(...result.addedCurveIds);
      }
      for (const componentId of componentIds) {
        const component = objects[componentId];
        if (!component || !isComponentObject(component)) continue;
        const position = { x: m.a * component.position.x + m.c * component.position.y + m.tx, y: m.b * component.position.x + m.d * component.position.y + m.ty };
        objects = { ...objects, [componentId]: { ...component, position } };
      }
      const updated: GroupObject = { ...group, memberIds: [...group.memberIds, ...addedCurveIds] };
      return {
        ...project,
        modifiedAt: command.at,
        objects: { ...objects, [group.id]: updated }
      };
    }
    case 'group.paste': {
      const sketch = project.objects[command.sketchId];
      if (!sketch || sketch.type !== 'sketch') throw new Error(`Unknown sketch: ${command.sketchId}`);
      const groupId = command.groupId!;
      const featureId = command.featureId!;
      if (project.objects[groupId]) throw new Error(`Object id already exists: ${groupId}`);
      if (project.features[featureId]) throw new Error(`Feature id already exists: ${featureId}`);
      const idSeed = command.idSeed ?? 'grp_paste';
      const memberIds: ObjectId[] = [];
      const curves = { ...sketch.curves };
      const curveIds = [...sketch.curveIds];
      const objects = { ...project.objects };
      let curveIndex = 0;
      let componentIndex = 0;
      for (const member of command.members) {
        if (member.kind === 'curve' && member.curve) {
          const curveId = `${idSeed}_c${(curveIndex += 1)}`;
          const segment = translateSegment(member.curve.segment, command.offsetX, command.offsetY);
          curves[curveId] = {
            id: curveId,
            kind: segment.type,
            closed: member.curve.closed,
            segment,
            wireDiameterMm: member.curve.wireDiameterMm
          };
          curveIds.push(curveId);
          memberIds.push(curveId);
          continue;
        }
        if (member.kind === 'component' && member.component) {
          const componentId = `${idSeed}_p${(componentIndex += 1)}`;
          const spec = member.component;
          const position = spec.position
            ? { x: spec.position.x + command.offsetX, y: spec.position.y + command.offsetY }
            : { x: command.offsetX, y: command.offsetY };
          const component = buildComponent(componentId, { ...spec, position } as ComponentSpec);
          validateComponent(component);
          objects[componentId] = component;
          memberIds.push(componentId);
        }
      }
      const group: GroupObject = {
        type: 'group',
        id: groupId,
        name: command.name.trim(),
        memberIds,
        childGroupIds: [],
        confidence: 'Preview'
      };
      validateGroup(group, project);
      const feature: Feature = {
        id: featureId,
        kind: 'group',
        name: group.name,
        objectId: groupId,
        confidence: 'Preview'
      };
      return {
        ...project,
        modifiedAt: command.at,
        objects: {
          ...objects,
          [sketch.id]: { ...sketch, curves, curveIds },
          [groupId]: group
        },
        objectIds: [...project.objectIds, groupId, ...memberIds.filter((id) => objects[id])],
        featureIds: [...project.featureIds, featureId],
        features: { ...project.features, [featureId]: feature }
      };
    }
    case 'library.add': {
      const libraryId = command.libraryId!;
      const library = project.library ?? {};
      if (library[libraryId]) throw new Error(`Library entry id already exists: ${libraryId}`);
      const entry: LibraryEntry = {
        id: libraryId,
        kind: command.kind,
        name: command.name.trim(),
        tags: [...(command.tags ?? [])],
        params: { ...command.params },
        source: 'user',
        description: command.description,
        componentKind: command.componentKind,
        recipeId: command.recipeId
      };
      validateLibraryEntry(entry);
      return {
        ...project,
        modifiedAt: command.at,
        library: { ...library, [libraryId]: entry }
      };
    }
    case 'library.remove': {
      const library = project.library ?? {};
      if (!library[command.libraryId]) throw new Error(`Unknown library entry: ${command.libraryId}`);
      const next = { ...library };
      delete next[command.libraryId];
      return {
        ...project,
        modifiedAt: command.at,
        library: next
      };
    }
    case 'recipe.insert': {
      const recipe = recipeById(command.recipeId);
      if (!recipe) throw new Error(`Unknown recipe: ${command.recipeId}`);
      const params = recipeParams(recipe, command.params ?? {});
      const instance = buildTechnique(recipe, params);
      const idSeed = command.idSeed ?? 'rcp';
      const offset = command.position ?? { x: 0, y: 0 };

      const sketchId = command.sketchId!;
      const existing = project.objects[sketchId];
      let sketch: SketchObject;
      const featureIds = [...project.featureIds];
      const features = { ...project.features };
      const objectIds = [...project.objectIds];
      const objects = { ...project.objects };
      if (existing) {
        if (existing.type !== 'sketch') throw new Error(`Object ${sketchId} is not a sketch`);
        sketch = existing;
      } else {
        const sketchFeatureId = command.sketchFeatureId!;
        if (project.features[sketchFeatureId]) {
          throw new Error(`Feature id already exists: ${sketchFeatureId}`);
        }
        sketch = {
          type: 'sketch',
          id: sketchId,
          name: recipe.name,
          curveIds: [],
          curves: {},
          confidence: 'Preview'
        };
        features[sketchFeatureId] = {
          id: sketchFeatureId,
          kind: 'sketch',
          name: recipe.name,
          objectId: sketchId,
          confidence: 'Preview',
          calculationConfidence: 'Exact'
        };
        featureIds.push(sketchFeatureId);
        objectIds.push(sketchId);
      }

      // The components of the technique.
      const memberIds: ObjectId[] = [];
      const localIds = new Map<string, ObjectId>();
      instance.components.forEach((entry, index) => {
        const componentId = `${idSeed}_p${index + 1}`;
        const spec = entry.spec;
        const component = buildComponent(componentId, {
          ...spec,
          position: {
            x: (spec.position?.x ?? 0) + offset.x,
            y: (spec.position?.y ?? 0) + offset.y
          }
        } as ComponentSpec);
        validateComponent(component);
        objects[componentId] = component;
        objectIds.push(componentId);
        memberIds.push(componentId);
        localIds.set(entry.id, componentId);
        const featureId = `${idSeed}_pf${index + 1}`;
        features[featureId] = {
          id: featureId,
          kind: component.type,
          name: component.name,
          objectId: componentId,
          confidence: 'Preview',
          calculationConfidence: 'Exact'
        };
        featureIds.push(featureId);
      });

      // The wire paths of the technique.
      const curves = { ...sketch.curves };
      const curveIds = [...sketch.curveIds];
      instance.paths.forEach((recipePath, index) => {
        const baseId = `${idSeed}_c${index + 1}`;
        const segments = recipePath.segments.map((segment) => translateSegment(segment, offset.x, offset.y));
        if (recipePath.wrapsComponent) {
          // A wrapped path is derived from the part it wraps: only its first
          // segment is inserted, the relation grows the rest.
          const first = segments[0];
          if (!first) return;
          curves[baseId] = {
            id: baseId,
            kind: first.type,
            closed: false,
            segment: first,
            wireDiameterMm: recipePath.wireDiameterMm
          };
          curveIds.push(baseId);
          memberIds.push(baseId);
          localIds.set(recipePath.id, baseId);
          return;
        }
        segments.forEach((segment, segmentIndex) => {
          const curveId = segmentIndex === 0 ? baseId : `${baseId}_${segmentIndex + 1}`;
          curves[curveId] = {
            id: curveId,
            kind: segment.type,
            closed: recipePath.closed === true && segments.length === 1,
            segment,
            wireDiameterMm: recipePath.wireDiameterMm
          };
          curveIds.push(curveId);
          memberIds.push(curveId);
          if (segmentIndex === 0) localIds.set(recipePath.id, curveId);
        });
      });

      const updatedSketch: SketchObject = { ...sketch, curves, curveIds };
      objects[sketchId] = updatedSketch;

      // The relations of the technique: they keep the wire on the part.
      const relations = { ...(project.relations ?? {}) };
      const relationIds: ObjectId[] = [];
      const relationProject: Project = { ...project, objects, objectIds, features, featureIds };
      instance.relations.forEach((recipeRelation, index) => {
        const driverId = localIds.get(recipeRelation.driver);
        const targetId = localIds.get(recipeRelation.target);
        if (!driverId || !targetId) {
          throw new Error(`The relation ${recipeRelation.id} of ${recipe.name} points at an unknown part`);
        }
        const relationId = `${idSeed}_rel${index + 1}`;
        const relation = relationFromSpec(relationId, {
          type: 'wrapAround',
          driver: { kind: 'component', id: driverId },
          target: { kind: 'curve', id: targetId, sketchId },
          clearanceMm: recipeRelation.clearanceMm,
          wireDiameterMm: recipeRelation.wireDiameterMm,
          ...(recipeRelation.cornerRadiusMm === undefined
            ? {}
            : { cornerRadiusMm: recipeRelation.cornerRadiusMm })
        });
        validateRelation(relation, relationProject);
        relations[relationId] = relation;
        relationIds.push(relationId);
      });

      // The named wire section: the technique becomes a group.
      const groupId = command.groupId!;
      const groupFeatureId = command.featureId!;
      if (project.objects[groupId]) throw new Error(`Object id already exists: ${groupId}`);
      if (project.features[groupFeatureId]) throw new Error(`Feature id already exists: ${groupFeatureId}`);
      const group: GroupObject = {
        type: 'group',
        id: groupId,
        name: instance.groupName,
        memberIds,
        childGroupIds: [],
        confidence: 'Preview'
      };
      validateGroup(group, relationProject);
      features[groupFeatureId] = {
        id: groupFeatureId,
        kind: 'group',
        name: group.name,
        objectId: groupId,
        confidence: 'Preview'
      };
      featureIds.push(groupFeatureId);
      objects[groupId] = group;
      objectIds.push(groupId);

      const inserted: Project = {
        ...project,
        modifiedAt: command.at,
        objects,
        objectIds,
        features,
        featureIds,
        relations
      };

      // Derive the relations now, so the section holds the derived curves too.
      const derived = recomputeRelations(inserted);
      const generated: ObjectId[] = [];
      for (const relationId of relationIds) {
        const relation = derived.relations[relationId];
        if (relation && relation.type === 'wrapAround') {
          generated.push(...(relation.generatedCurveIds ?? []));
        }
      }
      const section: GroupObject = {
        ...group,
        memberIds: [...new Set([...memberIds, ...generated])]
      };
      return {
        ...derived,
        objects: { ...derived.objects, [groupId]: section }
      };
    }
  }
}

/** Find a group or fail with a clear message. */
function findGroup(project: Project, groupId: ObjectId): GroupObject {
  const group = project.objects[groupId];
  if (!group || !isGroupObject(group)) throw new Error(`Unknown group: ${groupId}`);
  return group;
}

/** The sketch that owns a curve. */
function findSketchIdOfCurve(project: Project, curveId: ObjectId): ObjectId | undefined {
  for (const objectId of project.objectIds) {
    const object = project.objects[objectId];
    if (!object || object.type !== 'sketch') continue;
    if (object.curves[curveId]) return object.id;
  }
  return undefined;
}

/** Every member of a group has to exist: an object or a curve of a sketch. */
function assertGroupMembersExist(project: Project, memberIds: ObjectId[]): void {
  for (const memberId of memberIds) {
    if (project.objects[memberId]) continue;
    if (findSketchIdOfCurve(project, memberId)) continue;
    throw new Error(`Unknown group member: ${memberId}`);
  }
}
