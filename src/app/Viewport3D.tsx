import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, TransformControls } from '@react-three/drei';
import type { RenderedCurve } from './sketchGeometry';
import { weaveGroupTransform, type RenderedWeave, type RenderedWeaveStrand } from './weaveRendering';
import { tubeSpecForCurve } from './tubeSpec';
import { presetCamera, type ViewPreset } from './viewPresets';
import type { Vec3 } from '../features/weave/engine/geometry/path3d';

export interface Viewport3DProps {
  curves: RenderedCurve[];
  /** Woven panels with their real 3D strands. */
  weaves?: RenderedWeave[];
  wireDiameterMm: number;
  selectedCurveId?: string;
  onSelectCurve?: (curveId: string, additive: boolean) => void;
  onMissSelection?: () => void;
  viewPreset?: ViewPreset;
  /** The weave whose contents are open; null shows the parent scene. */
  contentsWeaveId?: string | null;
  /** The strand picked inside the contents of a weave. */
  selectedStrandId?: string | null;
  /** The weave picked in the parent scene — it gets the instance gizmo. */
  selectedWeaveId?: string | null;
  /** Move or turn the instance gizmo. */
  gizmoMode?: 'translate' | 'rotate';
  onSelectWeave?: (weaveId: string | null) => void;
  onSelectStrand?: (weaveId: string, strandId: string | null) => void;
  /** The instance gizmo was released: the weave moves and turns as one object. */
  onPlaceWeave?: (weaveId: string, positionMm: Vec3, rotationDeg: Vec3) => void;
  /** A whole strand was dragged inside the contents of a weave. */
  onMoveStrand?: (weaveId: string, strandKey: string, delta: Vec3) => void;
  /** One spot of a strand was pulled inside the contents of a weave. */
  onPullStrand?: (weaveId: string, strandKey: string, t: number, delta: Vec3) => void;
}

interface TubeMesh {
  curveId: string;
  geometry: THREE.TubeGeometry;
  selected: boolean;
}

interface ViewportThemeColors {
  canvas: string;
  gridMajor: string;
  gridMinor: string;
  selection: string;
  resin: string;
  brass: string;
  silver: string;
}

function viewportThemeColors(): ViewportThemeColors {
  const styles = typeof window === 'undefined' ? null : window.getComputedStyle(document.documentElement);
  const read = (name: string) => styles?.getPropertyValue(name).trim() ?? '';
  return {
    canvas: read('--color-canvas'),
    gridMajor: read('--color-grid-major'),
    gridMinor: read('--color-grid-minor'),
    selection: read('--color-selection'),
    resin: read('--color-material-resin'),
    brass: read('--color-material-brass'),
    silver: read('--color-material-silver')
  };
}

interface WeaveTubeMesh {
  id: string;
  weaveId: string;
  role: 'base' | 'weft';
  key: string;
  geometry: THREE.TubeGeometry;
  selected: boolean;
  handShaped: boolean;
}

function CameraRig({
  preset,
  distance,
  target
}: {
  preset: ViewPreset;
  distance: number;
  target?: Vec3;
}) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as { target?: THREE.Vector3; update?: () => void } | null;
  useEffect(() => {
    const { position, up } = presetCamera(preset, distance);
    camera.up.set(up[0], up[1], up[2]);
    camera.position.set(position[0], position[1], position[2]);
    const look = target ?? { x: 0, y: 0, z: 0 };
    camera.lookAt(look.x, look.y, look.z);
    if (controls?.target) {
      controls.target.set(look.x, look.y, look.z);
      controls.update?.();
    }
  }, [preset, distance, camera, controls, target?.x, target?.y, target?.z]);
  return null;
}

/** The points a maker can grab along a strand, with their place on the wire. */
interface StrandHandle {
  t: number;
  point: THREE.Vector3;
}

function strandHandles(strand: RenderedWeaveStrand): StrandHandle[] {
  const points = strand.localPoints;
  if (points.length < 2) return [];
  const count = Math.max(2, Math.min(24, Math.round(strand.lengthMm / 6)));
  const handles: StrandHandle[] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const scaled = t * (points.length - 1);
    const low = Math.floor(scaled);
    const high = Math.min(points.length - 1, low + 1);
    const mix = scaled - low;
    const a = points[low];
    const b = points[high];
    handles.push({
      t,
      point: new THREE.Vector3(a.x + (b.x - a.x) * mix, a.y + (b.y - a.y) * mix, a.z + (b.z - a.z) * mix)
    });
  }
  return handles;
}

/**
 * The point handles of the selected strand.
 *
 * A handle is grabbed directly: the wire follows the pointer in the plane of
 * the screen, and the pull is committed when the pointer is released.
 */
function StrandHandles({
  strand,
  onPull
}: {
  strand: RenderedWeaveStrand;
  onPull: (t: number, delta: Vec3) => void;
}) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const controls = useThree((s) => s.controls) as { enabled: boolean } | null;
  const [drag, setDrag] = useState<{
    t: number;
    start: THREE.Vector3;
    plane: THREE.Plane;
    current: THREE.Vector3;
  } | null>(null);
  const handles = useMemo(() => strandHandles(strand), [strand]);

  const pointerOnPlane = (event: ThreeEvent<PointerEvent>, plane: THREE.Plane): THREE.Vector3 | null => {
    const rect = gl.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const target = new THREE.Vector3();
    return raycaster.ray.intersectPlane(plane, target) ? target : null;
  };

  if (handles.length === 0) return null;
  return (
    <group>
      {handles.map((handle) => {
        const dragged = drag && drag.t === handle.t ? drag.current : handle.point;
        return (
          <mesh
            key={handle.t}
            position={[dragged.x, dragged.y, dragged.z]}
            onPointerDown={(event) => {
              event.stopPropagation();
              const normal = camera.getWorldDirection(new THREE.Vector3()).negate();
              const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, handle.point);
              setDrag({ t: handle.t, start: handle.point.clone(), plane, current: handle.point.clone() });
              if (controls) controls.enabled = false;
              (
                event.target as unknown as { setPointerCapture?: (id: number) => void }
              ).setPointerCapture?.(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!drag) return;
              event.stopPropagation();
              const hit = pointerOnPlane(event, drag.plane);
              if (!hit) return;
              setDrag({ ...drag, current: hit });
            }}
            onPointerUp={(event) => {
              if (!drag) return;
              event.stopPropagation();
              const hit = pointerOnPlane(event, drag.plane);
              const delta = (hit ?? drag.current).clone().sub(drag.start);
              setDrag(null);
              if (controls) controls.enabled = true;
              (
                event.target as unknown as { releasePointerCapture?: (id: number) => void }
              ).releasePointerCapture?.(event.pointerId);
              onPull(drag.t, { x: delta.x, y: delta.y, z: delta.z });
            }}
          >
            <sphereGeometry args={[Math.max(0.35, strand.wireDiameterMm), 12, 12]} />
            <meshBasicMaterial color={viewportThemeColors().selection} />
          </mesh>
        );
      })}
    </group>
  );
}

export function Viewport3D({
  curves,
  weaves = [],
  wireDiameterMm,
  selectedCurveId,
  onSelectCurve,
  onMissSelection,
  viewPreset = 'iso',
  contentsWeaveId = null,
  selectedStrandId = null,
  selectedWeaveId = null,
  gizmoMode = 'translate',
  onSelectWeave,
  onSelectStrand,
  onPlaceWeave,
  onMoveStrand,
  onPullStrand
}: Viewport3DProps) {
  const contents = useMemo(
    () => (contentsWeaveId ? (weaves.find((weave) => weave.id === contentsWeaveId) ?? null) : null),
    [weaves, contentsWeaveId]
  );
  // Inside the contents of a weave, the panel is alone in its own space.
  const visibleCurves = useMemo(() => (contents ? [] : curves), [contents, curves]);
  const visibleWeaves = useMemo(() => (contents ? [contents] : weaves), [contents, weaves]);

  const meshes = useMemo<TubeMesh[]>(() => {
    return visibleCurves.map((curve) => {
      const spec = tubeSpecForCurve(curve, curve.wireDiameterMm ?? wireDiameterMm);
      const points = curve.points.map((p) => new THREE.Vector3(p.x, p.y, 0));
      const path = new THREE.CatmullRomCurve3(points, curve.closed, 'centripetal', 0.5);
      const geometry = new THREE.TubeGeometry(path, spec.tubularSegments, spec.radiusMm, spec.radialSegments, curve.closed);
      return { curveId: curve.id, geometry, selected: curve.id === selectedCurveId };
    });
  }, [visibleCurves, wireDiameterMm, selectedCurveId]);

  // Woven strands are real 3D paths — the weaving wire really dives under
  // and over the base wires. The strands are always built in the space of the
  // weave; the group carries the placement of the panel. Inside the contents
  // of a weave the group stands still, so the maker works in that space.
  const weaveMeshes = useMemo<WeaveTubeMesh[]>(() => {
    const out: WeaveTubeMesh[] = [];
    for (const weave of visibleWeaves) {
      const inContents = contents?.id === weave.id;
      const offset = weaveGroupTransform(weave, inContents).offset;
      for (const strand of weave.strands) {
        if (strand.points.length < 2) continue;
        const points = strand.localPoints.map(
          (p) => new THREE.Vector3(p.x - offset.x, p.y - offset.y, p.z - offset.z)
        );
        const path = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
        const radiusMm = strand.wireDiameterMm / 2;
        const segments = Math.max(24, Math.min(600, Math.round(strand.lengthMm)));
        const geometry = new THREE.TubeGeometry(path, segments, radiusMm, 10, false);
        out.push({
          id: strand.id,
          weaveId: weave.id,
          role: strand.role,
          key: strand.key,
          geometry,
          selected: inContents && strand.id === selectedStrandId,
          handShaped: strand.handShaped === true
        });
      }
    }
    return out;
  }, [visibleWeaves, contents, selectedStrandId]);

  const size = useMemo(() => {
    let max = 40;
    for (const curve of visibleCurves) {
      for (const p of curve.points) max = Math.max(max, Math.abs(p.x), Math.abs(p.y));
    }
    for (const weave of visibleWeaves) {
      for (const strand of weave.strands) {
        for (const p of strand.points) max = Math.max(max, Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
      }
    }
    return max * 1.8 + 20;
  }, [visibleCurves, visibleWeaves]);

  const hasSelection = selectedCurveId !== undefined;
  const contentsTarget = contents ? contents.pivot : undefined;
  const themeColors = useMemo(viewportThemeColors, []);

  return (
    <Canvas
      camera={{ position: presetCamera('iso', size * 1.6).position, fov: 42 }}
      dpr={[1, 2]}
      onPointerMissed={() => {
        if (contents) onSelectStrand?.(contents.id, null);
        else onSelectWeave?.(null);
        onMissSelection?.();
      }}
    >
      <color attach="background" args={[themeColors.canvas]} />
      <ambientLight intensity={0.75} />
      <directionalLight position={[size, size, size]} intensity={1.4} />
      {/* construction plane: XY, z = 0 mm */}
      <gridHelper args={[size * 2, Math.max(10, Math.round(size / 10)), themeColors.gridMajor, themeColors.gridMinor]} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.01]} />
      <CameraRig preset={viewPreset} distance={size * 1.6} target={contentsTarget} />
      {meshes.map((mesh) => (
        <mesh
          key={mesh.curveId}
          geometry={mesh.geometry}
          onClick={(e) => {
            e.stopPropagation();
            const ne = e.nativeEvent as unknown as { shiftKey?: boolean };
            onSelectCurve?.(mesh.curveId, Boolean(ne?.shiftKey));
          }}
        >
          <meshStandardMaterial
            color={mesh.selected ? themeColors.selection : themeColors.resin}
            metalness={0.75}
            roughness={0.28}
            emissive={mesh.selected ? themeColors.selection : themeColors.resin}
            emissiveIntensity={mesh.selected ? 0.18 : 0.04}
            transparent={hasSelection && !mesh.selected}
            opacity={hasSelection && !mesh.selected ? 0.35 : 1}
          />
        </mesh>
      ))}
      {visibleWeaves.map((weave) => (
        <WeaveGroup
          key={weave.id}
          weave={weave}
          meshes={weaveMeshes.filter((mesh) => mesh.weaveId === weave.id)}
          inContents={contents?.id === weave.id}
          selectedWeaveId={selectedWeaveId}
          selectedStrandId={selectedStrandId}
          gizmoMode={gizmoMode}
          onSelectWeave={onSelectWeave}
          onSelectStrand={onSelectStrand}
          onPlaceWeave={onPlaceWeave}
          onMoveStrand={onMoveStrand}
          onPullStrand={onPullStrand}
        />
      ))}
      <OrbitControls makeDefault enableDamping dampingFactor={0.12} />
    </Canvas>
  );
}

/**
 * One woven panel: its strands, and — outside the contents — the gizmo that
 * moves and turns the whole panel as one object.
 */
function WeaveGroup({
  weave,
  meshes,
  inContents,
  selectedWeaveId,
  selectedStrandId,
  gizmoMode,
  onSelectWeave,
  onSelectStrand,
  onPlaceWeave,
  onMoveStrand,
  onPullStrand
}: {
  weave: RenderedWeave;
  meshes: WeaveTubeMesh[];
  inContents: boolean;
  selectedWeaveId: string | null;
  selectedStrandId: string | null;
  gizmoMode: 'translate' | 'rotate';
  onSelectWeave?: (weaveId: string | null) => void;
  onSelectStrand?: (weaveId: string, strandId: string | null) => void;
  onPlaceWeave?: (weaveId: string, positionMm: Vec3, rotationDeg: Vec3) => void;
  onMoveStrand?: (weaveId: string, strandKey: string, delta: Vec3) => void;
  onPullStrand?: (weaveId: string, strandKey: string, t: number, delta: Vec3) => void;
}) {
  const group = useRef<THREE.Group>(null);
  const strandMesh = useRef<THREE.Mesh>(null);
  const themeColors = useMemo(viewportThemeColors, []);
  const selectedStrand = meshes.find((mesh) => mesh.id === selectedStrandId) ?? null;
  const selectedStrandRecord = weave.strands.find((strand) => strand.id === selectedStrandId) ?? null;
  // The live transform of the panel while the gizmo is dragged.
  const [live, setLive] = useState<{ position: [number, number, number]; rotation: [number, number, number] } | null>(
    null
  );

  // The panel is turned around its own centre: the strands are built around
  // the pivot and the group carries the placement. Without a placement the
  // panel stays where it was solved — its centre is the pivot.
  const transform = weaveGroupTransform(weave, inContents);
  const rotation = inContents
    ? ([0, 0, 0] as [number, number, number])
    : (live?.rotation ?? transform.rotation);
  const position = inContents
    ? ([0, 0, 0] as [number, number, number])
    : (live?.position ?? transform.position);

  return (
    <>
      <group ref={group} position={position} rotation={rotation} name={`weave-${weave.id}`}>
        {meshes.map((mesh) => (
          <mesh
            key={mesh.id}
            ref={mesh.id === selectedStrandId ? strandMesh : undefined}
            geometry={mesh.geometry}
            userData={{ strandId: mesh.id, strandKey: mesh.key, weaveId: mesh.weaveId }}
            onClick={(e) => {
              e.stopPropagation();
              if (inContents) onSelectStrand?.(weave.id, mesh.id);
              else onSelectWeave?.(weave.id);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (!inContents) onSelectWeave?.(weave.id);
            }}
          >
            <meshStandardMaterial
              color={mesh.selected ? themeColors.selection : mesh.role === 'base' ? themeColors.brass : themeColors.silver}
              metalness={0.85}
              roughness={0.24}
              emissive={mesh.selected ? themeColors.selection : mesh.role === 'base' ? themeColors.brass : themeColors.silver}
              emissiveIntensity={mesh.selected ? 0.18 : 0.04}
            />
          </mesh>
        ))}
        {inContents && selectedStrandRecord && (
          <StrandHandles
            strand={selectedStrandRecord}
            onPull={(t, delta) => onPullStrand?.(weave.id, selectedStrandRecord.key, t, delta)}
          />
        )}
      </group>
      {inContents && selectedStrand && (
        <TransformControls
          key={`strand-${selectedStrand.id}`}
          object={strandMesh as React.RefObject<THREE.Object3D>}
          mode="translate"
          size={0.7}
          onMouseUp={() => {
            const mesh = strandMesh.current;
            if (!mesh) return;
            const delta = mesh.position.clone();
            mesh.position.set(0, 0, 0);
            if (delta.lengthSq() > 1e-12) {
              onMoveStrand?.(weave.id, selectedStrand.key, { x: delta.x, y: delta.y, z: delta.z });
            }
          }}
        />
      )}
      {!inContents && selectedWeaveId === weave.id && (
        <TransformControls
          key={`weave-${weave.id}`}
          object={group as React.RefObject<THREE.Object3D>}
          mode={gizmoMode}
          size={0.9}
          onObjectChange={() => {
            const target = group.current;
            if (!target) return;
            setLive({
              position: [target.position.x, target.position.y, target.position.z],
              rotation: [target.rotation.x, target.rotation.y, target.rotation.z]
            });
          }}
          onMouseUp={() => {
            const target = group.current;
            setLive(null);
            if (!target) return;
            const positionMm = { x: target.position.x, y: target.position.y, z: target.position.z };
            const rotationDeg = {
              x: (target.rotation.x * 180) / Math.PI,
              y: (target.rotation.y * 180) / Math.PI,
              z: (target.rotation.z * 180) / Math.PI
            };
            onPlaceWeave?.(weave.id, positionMm, rotationDeg);
          }}
        />
      )}
    </>
  );
}
