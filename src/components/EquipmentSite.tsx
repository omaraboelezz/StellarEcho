// src/components/EquipmentSite.tsx
// Renders the 3D space equipment (.glb model from /models/optimized/ via modelLoader.ts)
// on the celestial body's surface at its historical (lat, lon) coordinates, and smoothly
// transforms it into an interactive NASA Holographic Projection when selected.
//
// Performance Optimizations:
//  - True on-demand streaming: models download ONLY when inspected, playing cinematic, or cached.
//  - Meshopt + WebP optimized GLBs (178.8 MB -> 6.55 MB total; ~0.4-0.66 MB per mission).
//  - Request deduplication + AbortController cancellation on unmount/switch.
//  - O(1) analytic bounding-sphere raycasting (zero CPU mesh raycast).
//  - Single-pass derivative wireframe + Fresnel shader (zero duplicate wireframe draw call).
//  - Cached GLB bounding-box normalization per URL + shared static hit/pedestal/cone geometries.
//  - Back-hemisphere horizon occlusion culling on planetary orbit view.

import { useMemo, useState, useEffect, useRef, memo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import type { Landmark } from '../data/landmarks';
import { latLonToVector3 } from '../lib/cinematic';
import { getDeviceQualityProfile } from '../lib/deviceQuality';
import { isModelCached } from '../lib/modelLoader';
import { useModelAsset } from '../hooks/useModelAsset';
import {
  applyEquipmentHologramShader,
  createHologramPedestalMaterial,
  createHologramScanPlaneMaterial,
  createVolumetricConeMaterial,
  type EquipmentHologramUniforms,
  type HologramDisplayMode,
} from '../lib/hologramShader';
import {
  DEFAULT_EQUIPMENT_LIGHTING,
  getSharedEquipmentEnvMap,
  prepareEquipmentPBRMaterial,
} from '../lib/equipmentLighting';

interface EquipmentSiteProps {
  landmark: Landmark;
  radius: number;
  isCinematic?: boolean;
  isInspected?: boolean;
  displayMode?: HologramDisplayMode;
  rescanKey?: number;
  onSelect?: (id: string) => void;
}

interface CachedGLBMeta {
  offset: THREE.Vector3;
  minY: number;
  maxY: number;
  horizRadius: number;
}

const glbMetaCache = new Map<string, CachedGLBMeta>();

// Shared static geometries & hit-proxy material (zero per-mount allocations)
const SHARED_UNIT_PLANE = new THREE.PlaneGeometry(1, 1);
const SHARED_VOLUMETRIC_CONE = new THREE.CylinderGeometry(0.96, 0.34, 0.9, 36, 1, true);
const SHARED_FALLBACK_OCTA = new THREE.OctahedronGeometry(0.32, 1);
const SHARED_HIT_PLANE = new THREE.PlaneGeometry(0.001, 0.001);
const SHARED_HIT_MAT = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
});

// O(1) Analytic Sphere Raycast for equipment hit-testing
const _hitSphere = new THREE.Sphere();
const _hitPoint = new THREE.Vector3();
const _worldScale = new THREE.Vector3();

function equipmentSphereRaycast(
  this: THREE.Mesh,
  raycaster: THREE.Raycaster,
  intersects: THREE.Intersection[]
) {
  this.getWorldPosition(_hitSphere.center);
  this.getWorldScale(_worldScale);
  _hitSphere.radius = Math.max(_worldScale.x, _worldScale.y, _worldScale.z) * 0.65;
  if (!raycaster.ray.intersectSphere(_hitSphere, _hitPoint)) return;
  const distance = raycaster.ray.origin.distanceTo(_hitPoint);
  if (distance < raycaster.near || distance > raycaster.far) return;
  intersects.push({ distance, point: _hitPoint.clone(), object: this });
}

interface HolographicGLBProps {
  scene: THREE.Group;
  url: string;
  isHoloActive: boolean;
  displayMode: HologramDisplayMode;
  rescanKey: number;
}

const HolographicGLBModel = memo(function HolographicGLBModel({
  scene,
  url,
  isHoloActive,
  displayMode,
  rescanKey,
}: HolographicGLBProps) {
  const gl = useThree((s) => s.gl);
  const scanPlaneRef = useRef<THREE.Mesh>(null);
  const scanProgressRef = useRef(0);
  const holoMixRef = useRef(0);
  const prevHoloActive = useRef(false);
  const prevRescanKey = useRef(rescanKey);

  const {
    rootGroup,
    bodyMaterials,
    bodyUniforms,
    scanPlaneMaterial,
    modelHeight,
    modelRadius,
  } = useMemo(() => {
    let meta = glbMetaCache.get(url);
    if (!meta) {
      scene.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(scene);
      const center = new THREE.Vector3();
      const sizeVec = new THREE.Vector3(1, 1, 1);
      if (!rawBox.isEmpty()) {
        rawBox.getCenter(center);
        rawBox.getSize(sizeVec);
      }
      const offset = new THREE.Vector3(-center.x, -(rawBox.isEmpty() ? 0 : rawBox.min.y), -center.z);
      const height = Math.max(sizeVec.y, 0.15);
      meta = {
        offset,
        minY: 0,
        maxY: height,
        horizRadius: Math.max(sizeVec.x, sizeVec.z, 0.5) * 0.62,
      };
      glbMetaCache.set(url, meta);
    }

    const root = scene.clone(true);
    root.position.copy(meta.offset);
    root.updateMatrixWorld(true);

    const bMats: THREE.MeshStandardMaterial[] = [];
    const bUniforms: EquipmentHologramUniforms[] = [];
    const envMap = getSharedEquipmentEnvMap(gl);
    const maxAnisotropy = Math.min(
      gl.capabilities.getMaxAnisotropy(),
      getDeviceQualityProfile().maxAnisotropy
    );

    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.raycast = () => null;

        if (!mesh.geometry.attributes.normal) {
          mesh.geometry = mesh.geometry.clone();
          mesh.geometry.computeVertexNormals();
        }

        const meshToRoot = mesh.matrixWorld.clone();
        const origMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const clonedMaterials: THREE.MeshStandardMaterial[] = origMaterials.map((origMat) => {
          const pbrMat = prepareEquipmentPBRMaterial(
            origMat,
            envMap,
            maxAnisotropy,
            DEFAULT_EQUIPMENT_LIGHTING
          );
          const holoUniforms = applyEquipmentHologramShader(pbrMat, {
            minY: meta!.minY,
            maxY: meta!.maxY,
            meshToRoot,
            rimColor: DEFAULT_EQUIPMENT_LIGHTING.physicalRim.color,
            rimStrength: DEFAULT_EQUIPMENT_LIGHTING.physicalRim.strength,
            rimPower: DEFAULT_EQUIPMENT_LIGHTING.physicalRim.power,
          });
          bMats.push(pbrMat);
          bUniforms.push(holoUniforms);
          return pbrMat;
        });

        mesh.material = Array.isArray(mesh.material) ? clonedMaterials : clonedMaterials[0];
        mesh.renderOrder = 2;
      }
    });

    const sPlaneMat = createHologramScanPlaneMaterial();

    return {
      rootGroup: root,
      bodyMaterials: bMats,
      bodyUniforms: bUniforms,
      scanPlaneMaterial: sPlaneMat,
      modelHeight: meta.maxY - meta.minY,
      modelRadius: meta.horizRadius,
    };
  }, [scene, url, gl]);

  // Dispose cloned PBR materials and scan plane shader on unmount (shared envMap & GLTF maps stay cached)
  useEffect(() => {
    return () => {
      bodyMaterials.forEach((m) => m.dispose());
      scanPlaneMaterial.dispose();
    };
  }, [bodyMaterials, scanPlaneMaterial]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const elapsed = state.clock.elapsedTime;

    if (
      (isHoloActive && !prevHoloActive.current) ||
      (isHoloActive && rescanKey !== prevRescanKey.current)
    ) {
      scanProgressRef.current = 0.0;
    }
    prevHoloActive.current = isHoloActive;
    prevRescanKey.current = rescanKey;

    const targetHoloMix = !isHoloActive ? 0.0 : displayMode === 'physical' ? 0.0 : 1.0;
    const targetWireBoost =
      displayMode === 'hologram' ? 1.05 : displayMode === 'hybrid' ? 0.48 : 0.0;

    // Skip uniform updates completely when idle in physical state on the surface
    if (!isHoloActive && holoMixRef.current <= 0.002) {
      if (holoMixRef.current !== 0) {
        holoMixRef.current = 0;
        for (let i = 0; i < bodyUniforms.length; i++) {
          bodyUniforms[i].uHoloMix.value = 0;
        }
        if (scanPlaneRef.current) scanPlaneRef.current.visible = false;
      }
      return;
    }

    holoMixRef.current = THREE.MathUtils.damp(holoMixRef.current, targetHoloMix, 6.5, dt);

    if (isHoloActive && scanProgressRef.current < 1.35) {
      scanProgressRef.current = Math.min(1.35, scanProgressRef.current + dt * 0.92);
    } else if (!isHoloActive) {
      scanProgressRef.current = THREE.MathUtils.damp(scanProgressRef.current, 0.0, 5.0, dt);
    }

    for (let i = 0; i < bodyUniforms.length; i++) {
      const u = bodyUniforms[i];
      u.uTime.value = elapsed;
      u.uHoloMix.value = holoMixRef.current;
      u.uScanProgress.value = scanProgressRef.current;
      u.uWireframeBoost.value = targetWireBoost;
    }

    if (scanPlaneRef.current) {
      scanPlaneMaterial.uniforms.uTime.value = elapsed;
      const isInitialScan = scanProgressRef.current < 1.12;
      const sweepNormY = isInitialScan
        ? Math.min(1.0, scanProgressRef.current)
        : (elapsed * 0.28) % 1.0;

      scanPlaneRef.current.position.y = sweepNormY * modelHeight;
      const edgeFade = Math.sin(sweepNormY * Math.PI);
      const planeAlpha = holoMixRef.current * (isInitialScan ? 0.92 : 0.42 * edgeFade);
      scanPlaneMaterial.uniforms.uOpacity.value = planeAlpha;
      scanPlaneRef.current.visible = planeAlpha > 0.02;
    }
  });

  const scanDiameter = modelRadius * 2.35;

  return (
    <group>
      <primitive object={rootGroup} />

      {/* Horizontal Laser Scan Disc sweeping vertically through the 3D model */}
      <mesh
        ref={scanPlaneRef}
        geometry={SHARED_UNIT_PLANE}
        scale={[scanDiameter, scanDiameter, 1]}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        material={scanPlaneMaterial}
        renderOrder={4}
        visible={false}
        raycast={() => null}
      />
    </group>
  );
});

/**
 * Lightweight animated holographic wireframe beacon displayed before a model is selected
 * and while the optimized .glb streams in asynchronously on demand.
 */
function FallbackEquipment({ pulsing = false }: { pulsing?: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (ref.current) {
      ref.current.rotation.y = state.clock.elapsedTime * (pulsing ? 2.4 : 1.4);
    }
  });
  return (
    <mesh
      ref={ref}
      geometry={SHARED_FALLBACK_OCTA}
      position={[0, 0.38, 0]}
      raycast={() => null}
    >
      <meshBasicMaterial
        color={pulsing ? '#38bdf8' : '#00f0ff'}
        wireframe
        transparent
        opacity={pulsing ? 0.9 : 0.65}
        toneMapped={false}
      />
    </mesh>
  );
}

const _worldPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();
const _siteNormal = new THREE.Vector3();
const _toCam = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

const EquipmentSite = memo(function EquipmentSite({
  landmark,
  radius,
  isCinematic = false,
  isInspected = false,
  displayMode = 'hologram',
  rescanKey = 0,
  onSelect,
}: EquipmentSiteProps) {
  const [hovered, setHovered] = useState(false);
  const anchorRef = useRef<THREE.Group>(null);
  const contentGroupRef = useRef<THREE.Group>(null);
  const modelGroupRef = useRef<THREE.Group>(null);
  const coneMeshRef = useRef<THREE.Mesh>(null);

  // Stream the 3D GLB ONLY when this landmark is actively inspected, in cinematic mode, or already cached
  const shouldLoadModel =
    Boolean(landmark.modelUrl) &&
    (isInspected || isCinematic || isModelCached(landmark.modelUrl));
  const { snapshot: modelSnap } = useModelAsset(landmark.modelUrl, shouldLoadModel);

  const { position, quaternion } = useMemo(() => {
    const p = latLonToVector3(landmark.lat, landmark.lon, radius);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      p.clone().normalize()
    );
    return { position: p, quaternion: q };
  }, [landmark.lat, landmark.lon, radius]);

  const coneMaterial = useMemo(() => createVolumetricConeMaterial(), []);
  const pedestalMaterial = useMemo(() => createHologramPedestalMaterial(), []);

  useEffect(() => {
    return () => {
      coneMaterial.dispose();
      pedestalMaterial.dispose();
      document.body.style.cursor = 'auto';
    };
  }, [coneMaterial, pedestalMaterial]);

  const baseScale = radius * landmark.modelScale * (isCinematic ? 1.0 : 2.15);
  const surfaceSink = -radius * (isCinematic ? 0.0018 : 0.0035);
  const isHoloActive = isInspected && !isCinematic;
  const hoverMixRef = useRef(0);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const elapsed = state.clock.elapsedTime;

    if (anchorRef.current && contentGroupRef.current) {
      if (isInspected || isCinematic) {
        contentGroupRef.current.visible = true;
      } else {
        anchorRef.current.getWorldPosition(_worldPos);
        anchorRef.current.getWorldQuaternion(_worldQuat);
        _siteNormal.copy(_up).applyQuaternion(_worldQuat);
        _toCam.copy(state.camera.position).sub(_worldPos).normalize();
        const facingDot = _siteNormal.dot(_toCam);
        contentGroupRef.current.visible = facingDot > -0.16;
        if (!contentGroupRef.current.visible) return;
      }
    }

    const targetActive = isHoloActive ? 1.0 : hovered && !isCinematic ? 0.42 : 0.16;
    hoverMixRef.current = THREE.MathUtils.damp(hoverMixRef.current, targetActive, 6.0, dt);

    pedestalMaterial.uniforms.uTime.value = elapsed;
    pedestalMaterial.uniforms.uIntensity.value = hoverMixRef.current;

    const coneIntensity = isHoloActive && displayMode !== 'physical' ? hoverMixRef.current : 0.0;
    if (coneIntensity > 0.01) {
      coneMaterial.uniforms.uTime.value = elapsed;
      coneMaterial.uniforms.uIntensity.value = coneIntensity;
    }
    if (coneMeshRef.current) {
      coneMeshRef.current.visible = coneIntensity > 0.02;
    }

    if (modelGroupRef.current) {
      const targetScale = isHoloActive ? baseScale * 1.18 : baseScale;
      const curScale = THREE.MathUtils.damp(modelGroupRef.current.scale.x, targetScale, 6.0, dt);
      modelGroupRef.current.scale.setScalar(curScale);

      const hoverFloat =
        isHoloActive && displayMode !== 'physical'
          ? baseScale * 0.065 + Math.sin(elapsed * 2.1) * baseScale * 0.015
          : 0;
      const targetY = surfaceSink + hoverFloat;
      modelGroupRef.current.position.y = THREE.MathUtils.damp(
        modelGroupRef.current.position.y,
        targetY,
        6.0,
        dt
      );
    }
  });

  const quality = useMemo(() => getDeviceQualityProfile(), []);
  const pedestalSize = baseScale * 2.5;
  const loadedScene = modelSnap?.status === 'ready' ? modelSnap.gltf?.scene ?? null : null;
  const isStreaming =
    modelSnap?.status === 'loading' || modelSnap?.status === 'decoding';

  return (
    <group
      ref={anchorRef}
      name={`anchor-${landmark.id}`}
      position={position}
      quaternion={quaternion}
    >
      <group ref={contentGroupRef}>
        {/* O(1) Analytic Bounding-Sphere Hit Proxy */}
        {!isCinematic && onSelect && (
          <mesh
            position={[0, baseScale * 0.4, 0]}
            scale={baseScale}
            geometry={SHARED_HIT_PLANE}
            material={SHARED_HIT_MAT}
            raycast={equipmentSphereRaycast}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(landmark.id);
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHovered(true);
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={(e) => {
              e.stopPropagation();
              setHovered(false);
              document.body.style.cursor = 'auto';
            }}
          />
        )}

        {/* Holographic Projector Pedestal & Dark Contrast Well on the planetary surface */}
        {!isCinematic && (
          <mesh
            geometry={SHARED_UNIT_PLANE}
            scale={[pedestalSize, pedestalSize, 1]}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, radius * 0.0012, 0]}
            material={pedestalMaterial}
            renderOrder={1}
            raycast={() => null}
          />
        )}

        {/* Soft Volumetric Upward Light Cone underneath the hologram */}
        {!isCinematic && (
          <mesh
            ref={coneMeshRef}
            geometry={SHARED_VOLUMETRIC_CONE}
            scale={[baseScale, baseScale, baseScale]}
            position={[0, baseScale * 0.44, 0]}
            material={coneMaterial}
            renderOrder={1}
            visible={false}
            raycast={() => null}
          />
        )}

        {/* 3D Equipment Model (streams on demand; shows wireframe beacon before selection or while loading) */}
        <group ref={modelGroupRef} scale={baseScale} position={[0, surfaceSink, 0]}>
          {loadedScene && landmark.modelUrl ? (
            <HolographicGLBModel
              scene={loadedScene}
              url={landmark.modelUrl}
              isHoloActive={isHoloActive}
              displayMode={displayMode}
              rescanKey={rescanKey}
            />
          ) : (
            <FallbackEquipment pulsing={isStreaming} />
          )}
        </group>

        {/* Floating cyan holographic energy particles when inspected */}
        {isHoloActive && displayMode !== 'physical' && (
          <Sparkles
            count={quality.sparkleCount.holo}
            scale={[baseScale * 1.8, baseScale * 1.4, baseScale * 1.8]}
            position={[0, baseScale * 0.65, 0]}
            size={2.1}
            speed={0.42}
            opacity={0.82}
            color="#00f5ff"
          />
        )}

        {/* Atmospheric dust motes during cinematic close-up */}
        {isCinematic && (
          <Sparkles
            count={quality.sparkleCount.cinematic}
            scale={[baseScale * 8, baseScale * 2.5, baseScale * 8]}
            position={[0, baseScale * 1.2, 0]}
            size={2}
            speed={0.25}
            opacity={0.6}
            color="#ffd9a8"
          />
        )}
      </group>
    </group>
  );
});

export default EquipmentSite;
