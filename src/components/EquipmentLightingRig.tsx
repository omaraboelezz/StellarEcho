// src/components/EquipmentLightingRig.tsx
//
// Single shared 3-point cinematic lighting rig (Warm Solar Key + Cool Soft Fill + Subtle Blue Rim)
// mounted once in Scene.tsx. Tracks the currently inspected or cinematic equipment landmark anchor
// along its local planetary surface normal and camera azimuth — zero duplicate lights per model,
// zero shadow maps, and zero runtime visibility toggling.

import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { celestialBodies } from '../data/planets';
import { getLandmark } from '../data/landmarks';
import {
  computeEffectiveRigIntensities,
  computeEquipmentLightBasis,
  computeLocalLightPosition,
  computeSunCompensationFactor,
  mergeEquipmentLightingConfig,
  type EquipmentLightingOverrides,
} from '../lib/equipmentLighting';

interface EquipmentLightingRigProps {
  inspectedLandmarkId?: string | null;
  activeLandmarkId?: string | null;
  config?: EquipmentLightingOverrides;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

const EquipmentLightingRig = memo(function EquipmentLightingRig({
  inspectedLandmarkId = null,
  activeLandmarkId = null,
  config,
}: EquipmentLightingRigProps) {
  const keyLightRef = useRef<THREE.PointLight>(null);
  const fillLightRef = useRef<THREE.PointLight>(null);
  const rimLightRef = useRef<THREE.PointLight>(null);

  const mergedConfig = useMemo(() => mergeEquipmentLightingConfig(config), [config]);
  const colors = useMemo(
    () => ({
      key: new THREE.Color(mergedConfig.key.color),
      fill: new THREE.Color(mergedConfig.fill.color),
      rim: new THREE.Color(mergedConfig.rim.color),
    }),
    [mergedConfig.key.color, mergedConfig.fill.color, mergedConfig.rim.color]
  );

  const scratch = useMemo(
    () => ({
      site: new THREE.Vector3(),
      center: new THREE.Vector3(),
      toCam: new THREE.Vector3(),
      up: new THREE.Vector3(0, 1, 0),
      targetForward: new THREE.Vector3(0, 0, 1),
      smoothedForward: new THREE.Vector3(0, 0, 1),
      right: new THREE.Vector3(1, 0, 0),
      q: new THREE.Quaternion(),
      lightPos: new THREE.Vector3(),
    }),
    []
  );

  const activeWeightRef = useRef(0);
  const lastTrackedIdRef = useRef<string | null>(null);

  useFrame(({ camera, scene }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const keyLight = keyLightRef.current;
    const fillLight = fillLightRef.current;
    const rimLight = rimLightRef.current;
    if (!keyLight || !fillLight || !rimLight) return;

    const targetId = activeLandmarkId ?? inspectedLandmarkId ?? null;
    const targetWeight = targetId ? 1 : 0;
    activeWeightRef.current = THREE.MathUtils.damp(activeWeightRef.current, targetWeight, 7.0, dt);

    const switchedTarget = Boolean(targetId && targetId !== lastTrackedIdRef.current);
    if (targetId) {
      lastTrackedIdRef.current = targetId;
    }

    if (activeWeightRef.current <= 0.001 && !targetId) {
      lastTrackedIdRef.current = null;
      if (keyLight.intensity !== 0) keyLight.intensity = 0;
      if (fillLight.intensity !== 0) fillLight.intensity = 0;
      if (rimLight.intensity !== 0) rimLight.intensity = 0;
      return;
    }

    const trackId = targetId ?? lastTrackedIdRef.current;
    const landmark = trackId ? getLandmark(trackId) : undefined;
    const anchor = landmark ? scene.getObjectByName(`anchor-${landmark.id}`) : undefined;

    if (!landmark || !anchor) {
      keyLight.intensity = 0;
      fillLight.intensity = 0;
      rimLight.intensity = 0;
      return;
    }

    anchor.updateWorldMatrix(true, false);
    anchor.getWorldPosition(scratch.site);
    anchor.getWorldQuaternion(scratch.q);
    scratch.up.copy(WORLD_UP).applyQuaternion(scratch.q).normalize();

    const bodySize = celestialBodies[landmark.bodyId]?.size ?? 1;
    const isCinematic = Boolean(activeLandmarkId);
    const scale = bodySize * landmark.modelScale * (isCinematic ? 1.0 : 2.54);

    scratch.center.copy(scratch.site).addScaledVector(scratch.up, scale * 0.45);
    scratch.toCam.copy(camera.position).sub(scratch.center);

    computeEquipmentLightBasis(
      scratch.up,
      scratch.toCam,
      scratch.right,
      scratch.up,
      scratch.targetForward
    );

    if (switchedTarget || scratch.smoothedForward.lengthSq() < 1e-6) {
      scratch.smoothedForward.copy(scratch.targetForward);
    } else {
      const alpha = 1 - Math.exp(-8.0 * dt);
      scratch.smoothedForward.lerp(scratch.targetForward, alpha);
      // Re-project onto local tangent plane perpendicular to surface normal and re-normalize
      const dotUp = scratch.smoothedForward.dot(scratch.up);
      scratch.smoothedForward.addScaledVector(scratch.up, -dotUp);
      if (scratch.smoothedForward.lengthSq() < 1e-6) {
        scratch.smoothedForward.copy(scratch.targetForward);
      } else {
        scratch.smoothedForward.normalize();
      }
    }

    scratch.right.crossVectors(scratch.up, scratch.smoothedForward).normalize();

    const sunFactor = computeSunCompensationFactor(scratch.up, scratch.center);
    const intensities = computeEffectiveRigIntensities(
      mergedConfig,
      sunFactor,
      activeWeightRef.current
    );
    const cutoffDist = scale * mergedConfig.cutoffMultiplier;

    // 1. Key Light (warm solar illumination)
    computeLocalLightPosition(
      scratch.center,
      scratch.right,
      scratch.up,
      scratch.smoothedForward,
      scale * mergedConfig.key.distanceMultiplier,
      mergedConfig.key.elevationDeg,
      mergedConfig.key.azimuthDeg,
      scratch.lightPos
    );
    keyLight.position.copy(scratch.lightPos);
    keyLight.distance = cutoffDist;
    keyLight.color.copy(colors.key);
    keyLight.intensity = intensities.key;

    // 2. Fill Light (cool soft shadow lift)
    computeLocalLightPosition(
      scratch.center,
      scratch.right,
      scratch.up,
      scratch.smoothedForward,
      scale * mergedConfig.fill.distanceMultiplier,
      mergedConfig.fill.elevationDeg,
      mergedConfig.fill.azimuthDeg,
      scratch.lightPos
    );
    fillLight.position.copy(scratch.lightPos);
    fillLight.distance = cutoffDist;
    fillLight.color.copy(colors.fill);
    fillLight.intensity = intensities.fill;

    // 3. Rim Light (subtle cool-blue separation from space)
    computeLocalLightPosition(
      scratch.center,
      scratch.right,
      scratch.up,
      scratch.smoothedForward,
      scale * mergedConfig.rim.distanceMultiplier,
      mergedConfig.rim.elevationDeg,
      mergedConfig.rim.azimuthDeg,
      scratch.lightPos
    );
    rimLight.position.copy(scratch.lightPos);
    rimLight.distance = cutoffDist;
    rimLight.color.copy(colors.rim);
    rimLight.intensity = intensities.rim;
  }, 0);

  return (
    <group name="shared-equipment-lighting-rig">
      <pointLight ref={keyLightRef} intensity={0} decay={0} castShadow={false} />
      <pointLight ref={fillLightRef} intensity={0} decay={0} castShadow={false} />
      <pointLight ref={rimLightRef} intensity={0} decay={0} castShadow={false} />
    </group>
  );
});

export default EquipmentLightingRig;
