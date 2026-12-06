// src/lib/equipmentLighting.ts
//
// Shared cinematic 3-point + Space-Studio PMREM lighting system and GLTF PBR material calibrator
// for all 3D equipment models across StellarEcho.
//
// Designed for reusability and zero per-model light overhead:
//  - Key Light:   Warm solar main directional illumination revealing surface topology.
//  - Fill Light:  Cool soft secondary illumination opening shadowed crevices without washing depth.
//  - Rim Light:   Subtle cool-blue backlight separating silhouettes from deep space.
//  - Environment: Cached procedural Space-Studio PMREM cube texture attached ONLY to equipment
//                 materials so metallic & specular spacecraft parts gleam without brightening planets.

import * as THREE from 'three';

export interface EquipmentLightChannel {
  color: string;
  intensity: number;
  elevationDeg: number;
  azimuthDeg: number;
  distanceMultiplier: number;
}

export interface EquipmentLightingConfig {
  key: EquipmentLightChannel;
  fill: EquipmentLightChannel;
  rim: EquipmentLightChannel;
  cutoffMultiplier: number;
  sunCompensation: {
    minKeyScale: number;
    minFillScale: number;
    minRimScale: number;
  };
  environment: {
    pbrEnvIntensity: number;
    matteEnvIntensity: number;
  };
  physicalRim: {
    color: string;
    strength: number;
    power: number;
  };
  matteCalibration: {
    maxUntexturedRoughness: number;
    minUntexturedMetalness: number;
  };
}

export interface EquipmentLightingOverrides {
  key?: Partial<EquipmentLightChannel>;
  fill?: Partial<EquipmentLightChannel>;
  rim?: Partial<EquipmentLightChannel>;
  cutoffMultiplier?: number;
  sunCompensation?: Partial<EquipmentLightingConfig['sunCompensation']>;
  environment?: Partial<EquipmentLightingConfig['environment']>;
  physicalRim?: Partial<EquipmentLightingConfig['physicalRim']>;
  matteCalibration?: Partial<EquipmentLightingConfig['matteCalibration']>;
}

export const DEFAULT_EQUIPMENT_LIGHTING: EquipmentLightingConfig = {
  key: {
    color: '#fff6ea',
    intensity: 3.3,
    elevationDeg: 40,
    azimuthDeg: 36,
    distanceMultiplier: 2.5,
  },
  fill: {
    color: '#c9ddff',
    intensity: 1.55,
    elevationDeg: 18,
    azimuthDeg: -52,
    distanceMultiplier: 2.7,
  },
  rim: {
    color: '#4ea8ff',
    intensity: 1.85,
    elevationDeg: 28,
    azimuthDeg: 158,
    distanceMultiplier: 2.4,
  },
  cutoffMultiplier: 6.5,
  sunCompensation: {
    minKeyScale: 0.52,
    minFillScale: 0.78,
    minRimScale: 0.88,
  },
  environment: {
    pbrEnvIntensity: 1.35,
    matteEnvIntensity: 0.95,
  },
  physicalRim: {
    color: '#58a6ff',
    strength: 0.18,
    power: 3.2,
  },
  matteCalibration: {
    maxUntexturedRoughness: 0.62,
    minUntexturedMetalness: 0.14,
  },
};

export function mergeEquipmentLightingConfig(
  overrides?: EquipmentLightingOverrides
): EquipmentLightingConfig {
  if (!overrides) {
    return {
      key: { ...DEFAULT_EQUIPMENT_LIGHTING.key },
      fill: { ...DEFAULT_EQUIPMENT_LIGHTING.fill },
      rim: { ...DEFAULT_EQUIPMENT_LIGHTING.rim },
      cutoffMultiplier: DEFAULT_EQUIPMENT_LIGHTING.cutoffMultiplier,
      sunCompensation: { ...DEFAULT_EQUIPMENT_LIGHTING.sunCompensation },
      environment: { ...DEFAULT_EQUIPMENT_LIGHTING.environment },
      physicalRim: { ...DEFAULT_EQUIPMENT_LIGHTING.physicalRim },
      matteCalibration: { ...DEFAULT_EQUIPMENT_LIGHTING.matteCalibration },
    };
  }

  return {
    key: { ...DEFAULT_EQUIPMENT_LIGHTING.key, ...overrides.key },
    fill: { ...DEFAULT_EQUIPMENT_LIGHTING.fill, ...overrides.fill },
    rim: { ...DEFAULT_EQUIPMENT_LIGHTING.rim, ...overrides.rim },
    cutoffMultiplier: overrides.cutoffMultiplier ?? DEFAULT_EQUIPMENT_LIGHTING.cutoffMultiplier,
    sunCompensation: {
      ...DEFAULT_EQUIPMENT_LIGHTING.sunCompensation,
      ...overrides.sunCompensation,
    },
    environment: {
      ...DEFAULT_EQUIPMENT_LIGHTING.environment,
      ...overrides.environment,
    },
    physicalRim: {
      ...DEFAULT_EQUIPMENT_LIGHTING.physicalRim,
      ...overrides.physicalRim,
    },
    matteCalibration: {
      ...DEFAULT_EQUIPMENT_LIGHTING.matteCalibration,
      ...overrides.matteCalibration,
    },
  };
}

const _fallbackAxis = new THREE.Vector3();
const _sunNorm = new THREE.Vector3();
const _toSun = new THREE.Vector3();

/**
 * Computes an orthonormal local surface frame (right, up, forward) aligned with
 * the planetary surface normal and horizontal camera view direction.
 */
export function computeEquipmentLightBasis(
  surfaceNormal: THREE.Vector3,
  toCamera: THREE.Vector3,
  outRight: THREE.Vector3,
  outUp: THREE.Vector3,
  outForward: THREE.Vector3
): void {
  if (surfaceNormal.lengthSq() > 1e-10) {
    outUp.copy(surfaceNormal).normalize();
  } else {
    outUp.set(0, 1, 0);
  }

  const proj = toCamera.dot(outUp);
  outForward.copy(toCamera).addScaledVector(outUp, -proj);

  if (outForward.lengthSq() < 1e-6) {
    if (Math.abs(outUp.y) < 0.95) {
      _fallbackAxis.set(0, 1, 0);
    } else {
      _fallbackAxis.set(1, 0, 0);
    }
    outForward.crossVectors(_fallbackAxis, outUp);
  }

  outForward.normalize();
  outRight.crossVectors(outUp, outForward).normalize();
}

/**
 * Computes world-space light position around `center` given local tangent basis and spherical angles.
 * Azimuth 0 points toward `forward` (camera), +90 toward `right`, +180 behind model.
 */
export function computeLocalLightPosition(
  center: THREE.Vector3,
  right: THREE.Vector3,
  up: THREE.Vector3,
  forward: THREE.Vector3,
  radius: number,
  elevationDeg: number,
  azimuthDeg: number,
  outPos: THREE.Vector3
): THREE.Vector3 {
  const el = THREE.MathUtils.degToRad(elevationDeg);
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const horiz = Math.cos(el) * radius;

  return outPos
    .copy(center)
    .addScaledVector(right, Math.sin(az) * horiz)
    .addScaledVector(forward, Math.cos(az) * horiz)
    .addScaledVector(up, Math.sin(el) * radius);
}

/**
 * Returns 0..1 solar exposure factor for a landmark at `worldPos` relative to the Sun at (0,0,0).
 */
export function computeSunCompensationFactor(
  surfaceNormal: THREE.Vector3,
  worldPos: THREE.Vector3
): number {
  if (worldPos.lengthSq() < 1e-6 || surfaceNormal.lengthSq() < 1e-10) return 0;
  _sunNorm.copy(surfaceNormal).normalize();
  _toSun.copy(worldPos).negate().normalize();
  return THREE.MathUtils.clamp(_sunNorm.dot(_toSun), 0, 1);
}

/**
 * Scales Key, Fill, and Rim intensities cleanly based on sunlight exposure and rig activation weight.
 */
export function computeEffectiveRigIntensities(
  config: EquipmentLightingConfig,
  sunFactor: number,
  activeWeight: number
): { key: number; fill: number; rim: number } {
  const w = THREE.MathUtils.clamp(activeWeight, 0, 1);
  const s = THREE.MathUtils.clamp(sunFactor, 0, 1);
  return {
    key:
      config.key.intensity *
      THREE.MathUtils.lerp(1, config.sunCompensation.minKeyScale, s) *
      w,
    fill:
      config.fill.intensity *
      THREE.MathUtils.lerp(1, config.sunCompensation.minFillScale, s) *
      w,
    rim:
      config.rim.intensity *
      THREE.MathUtils.lerp(1, config.sunCompensation.minRimScale, s) *
      w,
  };
}

const envMapCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();

function makeStudioPanel(
  width: number,
  height: number,
  position: [number, number, number],
  hexColor: string,
  emissiveScale: number,
  disposables: Array<{ dispose: () => void }>
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width, height);
  const color = new THREE.Color(hexColor).multiplyScalar(emissiveScale);
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false });
  disposables.push(geo, mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.lookAt(0, 0, 0);
  return mesh;
}

/**
 * Generates and caches a lightweight procedural Space-Studio PMREM environment map per renderer.
 * Zero network fetches, reused across all equipment materials, and intentionally NOT applied to `scene.environment`.
 */
export function getSharedEquipmentEnvMap(gl: THREE.WebGLRenderer): THREE.Texture {
  const cached = envMapCache.get(gl);
  if (cached) return cached;

  const disposables: Array<{ dispose: () => void }> = [];
  const envScene = new THREE.Scene();

  const domeGeo = new THREE.SphereGeometry(12, 24, 16);
  const domeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#0d1729'),
    side: THREE.BackSide,
    toneMapped: false,
  });
  disposables.push(domeGeo, domeMat);
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  // Warm solar key softbox
  envScene.add(makeStudioPanel(8, 8, [6, 7, 5], '#fff5e4', 3.4, disposables));
  // Cool fill reflector panel
  envScene.add(makeStudioPanel(10, 7, [-7, 2.5, 4], '#c4daff', 1.65, disposables));
  // Overhead soft diffuser
  envScene.add(makeStudioPanel(9, 9, [0, 9, 0], '#dce9ff', 1.15, disposables));
  // Subtle cool-blue space rim strip
  envScene.add(makeStudioPanel(10, 4.5, [-2, 4.5, -8], '#3b82f6', 2.4, disposables));
  // Subtle planetary ground bounce panel
  envScene.add(makeStudioPanel(12, 12, [0, -8, 0], '#4a3f38', 0.65, disposables));

  const pmrem = new THREE.PMREMGenerator(gl);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromScene(envScene, 0.04);

  for (let i = 0; i < disposables.length; i++) {
    disposables[i].dispose();
  }
  pmrem.dispose();

  envMapCache.set(gl, rt.texture);
  return rt.texture;
}

function configureEquipmentTexture(
  tex: THREE.Texture | null | undefined,
  isColor: boolean,
  maxAnisotropy: number
): void {
  if (!tex) return;
  const targetColorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  let changed = false;
  if (tex.colorSpace !== targetColorSpace) {
    tex.colorSpace = targetColorSpace;
    changed = true;
  }
  if (maxAnisotropy > 0 && tex.anisotropy !== maxAnisotropy) {
    tex.anisotropy = maxAnisotropy;
    changed = true;
  }
  if (changed) {
    tex.needsUpdate = true;
  }
}

/**
 * Clones and calibrates a GLTF material into a physically accurate MeshStandardMaterial
 * without mutating the cached source GLTF material.
 */
export function prepareEquipmentPBRMaterial(
  origMat: THREE.Material | null | undefined,
  envMap: THREE.Texture | null,
  maxAnisotropy: number,
  config: EquipmentLightingConfig = DEFAULT_EQUIPMENT_LIGHTING
): THREE.MeshStandardMaterial {
  let mat: THREE.MeshStandardMaterial;

  if (origMat && (origMat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
    mat = (origMat as THREE.MeshStandardMaterial).clone();
  } else {
    const legacy = origMat as
      | (THREE.Material & { map?: THREE.Texture | null; color?: THREE.Color })
      | null
      | undefined;
    mat = new THREE.MeshStandardMaterial({
      color: legacy?.color ? legacy.color.clone() : new THREE.Color('#d8e6f5'),
      map: legacy?.map ?? null,
      roughness: 0.6,
      metalness: 0.14,
    });
  }

  configureEquipmentTexture(mat.map, true, maxAnisotropy);
  configureEquipmentTexture(mat.emissiveMap, true, maxAnisotropy);
  configureEquipmentTexture(mat.normalMap, false, maxAnisotropy);
  configureEquipmentTexture(mat.roughnessMap, false, maxAnisotropy);
  configureEquipmentTexture(mat.metalnessMap, false, maxAnisotropy);
  configureEquipmentTexture(mat.aoMap, false, maxAnisotropy);

  mat.envMap = envMap;
  mat.toneMapped = true;
  mat.side = THREE.DoubleSide;
  mat.transparent = true;
  mat.depthWrite = true;

  const hasPbrMaps = Boolean(mat.roughnessMap || mat.metalnessMap || mat.normalMap);
  if (hasPbrMaps) {
    mat.envMapIntensity = config.environment.pbrEnvIntensity;
    if (mat.normalMap && mat.normalScale.x === 0 && mat.normalScale.y === 0) {
      mat.normalScale.set(1, 1);
    }
  } else {
    mat.roughness = Math.min(mat.roughness, config.matteCalibration.maxUntexturedRoughness);
    mat.metalness = Math.max(mat.metalness, config.matteCalibration.minUntexturedMetalness);
    mat.envMapIntensity = config.environment.matteEnvIntensity;
  }

  mat.needsUpdate = true;
  return mat;
}
