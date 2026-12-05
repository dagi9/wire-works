import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { RenderedCurve } from './sketchGeometry';
import type { RenderedWeave } from './weaveRendering';
import { tubeSpecForCurve } from './tubeSpec';
import { presetCamera, type ViewPreset } from './viewPresets';

export interface Viewport3DProps {
  curves: RenderedCurve[];
  /** Woven panels with their real 3D strands. */
  weaves?: RenderedWeave[];
  wireDiameterMm: number;
  selectedCurveId?: string;
  onSelectCurve?: (curveId: string, additive: boolean) => void;
  onMissSelection?: () => void;
  viewPreset?: ViewPreset;
}

interface TubeMesh {
  curveId: string;
  geometry: THREE.TubeGeometry;
  selected: boolean;
}

interface WeaveTubeMesh {
  id: string;
  role: 'base' | 'weft';
  geometry: THREE.TubeGeometry;
}

function CameraRig({ preset, distance }: { preset: ViewPreset; distance: number }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as { target?: THREE.Vector3; update?: () => void } | null;
  useEffect(() => {
    const { position, up } = presetCamera(preset, distance);
    camera.up.set(up[0], up[1], up[2]);
    camera.position.set(position[0], position[1], position[2]);
    camera.lookAt(0, 0, 0);
    if (controls?.target) {
      controls.target.set(0, 0, 0);
      controls.update?.();
    }
  }, [preset, distance, camera, controls]);
  return null;
}

export function Viewport3D({ curves, weaves = [], wireDiameterMm, selectedCurveId, onSelectCurve, onMissSelection, viewPreset = 'iso' }: Viewport3DProps) {
  const meshes = useMemo<TubeMesh[]>(() => {
    return curves.map((curve) => {
      const spec = tubeSpecForCurve(curve, curve.wireDiameterMm ?? wireDiameterMm);
      const points = curve.points.map((p) => new THREE.Vector3(p.x, p.y, 0));
      const path = new THREE.CatmullRomCurve3(points, curve.closed, 'centripetal', 0.5);
      const geometry = new THREE.TubeGeometry(path, spec.tubularSegments, spec.radiusMm, spec.radialSegments, curve.closed);
      return { curveId: curve.id, geometry, selected: curve.id === selectedCurveId };
    });
  }, [curves, wireDiameterMm, selectedCurveId]);

  // Woven strands are real 3D paths — the weaving wire really dives under
  // and over the base wires.
  const weaveMeshes = useMemo<WeaveTubeMesh[]>(() => {
    const out: WeaveTubeMesh[] = [];
    for (const weave of weaves) {
      for (const strand of weave.strands) {
        if (strand.points.length < 2) continue;
        const points = strand.points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
        const path = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
        const radiusMm = strand.wireDiameterMm / 2;
        const segments = Math.max(24, Math.min(600, Math.round(strand.lengthMm)));
        const geometry = new THREE.TubeGeometry(path, segments, radiusMm, 10, false);
        out.push({ id: strand.id, role: strand.role, geometry });
      }
    }
    return out;
  }, [weaves]);

  const size = useMemo(() => {
    let max = 40;
    for (const curve of curves) {
      for (const p of curve.points) max = Math.max(max, Math.abs(p.x), Math.abs(p.y));
    }
    for (const weave of weaves) {
      for (const strand of weave.strands) {
        for (const p of strand.points) max = Math.max(max, Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
      }
    }
    return max * 1.8 + 20;
  }, [curves, weaves]);

  const hasSelection = selectedCurveId !== undefined;

  return (
    <Canvas
      camera={{ position: presetCamera('iso', size * 1.6).position, fov: 42 }}
      dpr={[1, 2]}
      onPointerMissed={() => onMissSelection?.()}
    >
      <color attach="background" args={['#0c0e12']} />
      <ambientLight intensity={0.75} />
      <directionalLight position={[size, size, size]} intensity={1.4} />
      {/* construction plane: XY, z = 0 mm */}
      <gridHelper args={[size * 2, Math.max(10, Math.round(size / 10)), '#2a3b46', '#1f232b']} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.01]} />
      <CameraRig preset={viewPreset} distance={size * 1.6} />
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
            color={mesh.selected ? '#ffd166' : '#35c4dc'}
            metalness={0.75}
            roughness={0.28}
            emissive={mesh.selected ? '#3a2f10' : '#06222a'}
            transparent={hasSelection && !mesh.selected}
            opacity={hasSelection && !mesh.selected ? 0.35 : 1}
          />
        </mesh>
      ))}
      {weaveMeshes.map((mesh) => (
        <mesh key={mesh.id} geometry={mesh.geometry}>
          <meshStandardMaterial
            color={mesh.role === 'base' ? '#e8b04b' : '#b8c6d1'}
            metalness={0.85}
            roughness={0.24}
            emissive={mesh.role === 'base' ? '#2a1d05' : '#101820'}
          />
        </mesh>
      ))}
      <OrbitControls makeDefault enableDamping dampingFactor={0.12} />
    </Canvas>
  );
}
