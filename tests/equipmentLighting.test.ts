// tests/equipmentLighting.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  DEFAULT_EQUIPMENT_LIGHTING,
  computeEffectiveRigIntensities,
  computeEquipmentLightBasis,
  computeLocalLightPosition,
  computeSunCompensationFactor,
  mergeEquipmentLightingConfig,
  prepareEquipmentPBRMaterial,
} from '../src/lib/equipmentLighting';

function assertOrthonormalRightHanded(
  right: THREE.Vector3,
  up: THREE.Vector3,
  forward: THREE.Vector3
) {
  assert.ok(Math.abs(right.length() - 1) < 1e-5, `right length ${right.length()}`);
  assert.ok(Math.abs(up.length() - 1) < 1e-5, `up length ${up.length()}`);
  assert.ok(Math.abs(forward.length() - 1) < 1e-5, `forward length ${forward.length()}`);
  assert.ok(Math.abs(right.dot(up)) < 1e-5, `right·up ${right.dot(up)}`);
  assert.ok(Math.abs(right.dot(forward)) < 1e-5, `right·forward ${right.dot(forward)}`);
  assert.ok(Math.abs(up.dot(forward)) < 1e-5, `up·forward ${up.dot(forward)}`);
  // Right-handed check: up x forward === right
  const cross = new THREE.Vector3().crossVectors(up, forward);
  assert.ok(cross.distanceTo(right) < 1e-5, 'Expected right-handed basis (up x forward = right)');
}

test('mergeEquipmentLightingConfig returns defaults and merges partial overrides cleanly', () => {
  const base = mergeEquipmentLightingConfig();
  assert.deepEqual(base, DEFAULT_EQUIPMENT_LIGHTING);

  const custom = mergeEquipmentLightingConfig({
    key: { intensity: 4.1 },
    rim: { color: '#60a5fa' },
    environment: { pbrEnvIntensity: 1.6 },
  });

  assert.equal(custom.key.intensity, 4.1);
  assert.equal(custom.key.color, DEFAULT_EQUIPMENT_LIGHTING.key.color);
  assert.equal(custom.rim.color, '#60a5fa');
  assert.equal(custom.rim.intensity, DEFAULT_EQUIPMENT_LIGHTING.rim.intensity);
  assert.equal(custom.environment.pbrEnvIntensity, 1.6);
  assert.equal(custom.environment.matteEnvIntensity, DEFAULT_EQUIPMENT_LIGHTING.environment.matteEnvIntensity);
  assert.equal(DEFAULT_EQUIPMENT_LIGHTING.key.intensity, 3.3);
});

test('computeEquipmentLightBasis produces orthonormal bases across equatorial, polar, southern, and overhead camera orientations', () => {
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const forward = new THREE.Vector3();

  const cases: Array<{ name: string; normal: THREE.Vector3; toCam: THREE.Vector3 }> = [
    {
      name: 'equatorial',
      normal: new THREE.Vector3(1, 0, 0),
      toCam: new THREE.Vector3(0.5, 0.2, 0.8),
    },
    {
      name: 'north-pole',
      normal: new THREE.Vector3(0, 1, 0),
      toCam: new THREE.Vector3(0.4, 0.9, -0.3),
    },
    {
      name: 'southern-hemisphere',
      normal: new THREE.Vector3(-0.3, -0.85, 0.43),
      toCam: new THREE.Vector3(0.6, -0.5, 0.5),
    },
    {
      name: 'overhead-along-normal',
      normal: new THREE.Vector3(0, 1, 0),
      toCam: new THREE.Vector3(0, 5, 0),
    },
    {
      name: 'overhead-oblique-normal',
      normal: new THREE.Vector3(0, 0, -1),
      toCam: new THREE.Vector3(0, 0, -4),
    },
  ];

  for (const c of cases) {
    computeEquipmentLightBasis(c.normal, c.toCam, right, up, forward);
    assertOrthonormalRightHanded(right, up, forward);
  }
});

test('computeLocalLightPosition places Key, Fill, and Rim at expected distances and directions', () => {
  const center = new THREE.Vector3(10, 2, -5);
  const right = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const forward = new THREE.Vector3(0, 0, 1);
  const radius = 2.5;
  const outPos = new THREE.Vector3();

  const keyPos = computeLocalLightPosition(
    center,
    right,
    up,
    forward,
    radius,
    DEFAULT_EQUIPMENT_LIGHTING.key.elevationDeg,
    DEFAULT_EQUIPMENT_LIGHTING.key.azimuthDeg,
    outPos
  ).clone();
  assert.ok(Math.abs(keyPos.distanceTo(center) - radius) < 1e-5);
  assert.ok(keyPos.y > center.y, 'Key light should be elevated above horizon');
  assert.ok(keyPos.x > center.x && keyPos.z > center.z, 'Key light should be in front-right quadrant');

  const fillPos = computeLocalLightPosition(
    center,
    right,
    up,
    forward,
    radius,
    DEFAULT_EQUIPMENT_LIGHTING.fill.elevationDeg,
    DEFAULT_EQUIPMENT_LIGHTING.fill.azimuthDeg,
    outPos
  ).clone();
  assert.ok(Math.abs(fillPos.distanceTo(center) - radius) < 1e-5);
  assert.ok(fillPos.x < center.x && fillPos.z > center.z, 'Fill light should sit on opposite front-left side');

  const rimPos = computeLocalLightPosition(
    center,
    right,
    up,
    forward,
    radius,
    DEFAULT_EQUIPMENT_LIGHTING.rim.elevationDeg,
    DEFAULT_EQUIPMENT_LIGHTING.rim.azimuthDeg,
    outPos
  ).clone();
  assert.ok(Math.abs(rimPos.distanceTo(center) - radius) < 1e-5);
  assert.ok(rimPos.z < center.z, 'Rim light should sit behind the model relative to camera forward');
});

test('computeSunCompensationFactor and computeEffectiveRigIntensities scale Key/Fill/Rim properly', () => {
  // Sunlit side: surface faces toward Sun at origin
  const sunlitFactor = computeSunCompensationFactor(
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(20, 0, 0)
  );
  assert.ok(Math.abs(sunlitFactor - 1) < 1e-5);

  // Night side: surface faces away from Sun at origin
  const nightFactor = computeSunCompensationFactor(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(20, 0, 0)
  );
  assert.equal(nightFactor, 0);

  const nightIntensities = computeEffectiveRigIntensities(DEFAULT_EQUIPMENT_LIGHTING, nightFactor, 1);
  assert.equal(nightIntensities.key, DEFAULT_EQUIPMENT_LIGHTING.key.intensity);
  assert.equal(nightIntensities.fill, DEFAULT_EQUIPMENT_LIGHTING.fill.intensity);
  assert.equal(nightIntensities.rim, DEFAULT_EQUIPMENT_LIGHTING.rim.intensity);

  const dayIntensities = computeEffectiveRigIntensities(DEFAULT_EQUIPMENT_LIGHTING, sunlitFactor, 1);
  assert.ok(dayIntensities.key < nightIntensities.key);
  assert.ok(
    Math.abs(
      dayIntensities.key -
        DEFAULT_EQUIPMENT_LIGHTING.key.intensity * DEFAULT_EQUIPMENT_LIGHTING.sunCompensation.minKeyScale
    ) < 1e-5
  );

  const offIntensities = computeEffectiveRigIntensities(DEFAULT_EQUIPMENT_LIGHTING, nightFactor, 0);
  assert.deepEqual(offIntensities, { key: 0, fill: 0, rim: 0 });
});

test('prepareEquipmentPBRMaterial clones without mutating source, preserves PBR maps, calibrates matte defaults, and fixes color spaces', () => {
  const dummyEnv = new THREE.Texture();

  // Case A: Textured PBR material (with normalMap & roughnessMap)
  const colorTex = new THREE.Texture();
  colorTex.colorSpace = THREE.NoColorSpace;
  const normalTex = new THREE.Texture();
  normalTex.colorSpace = THREE.SRGBColorSpace;
  const mrTex = new THREE.Texture();
  mrTex.colorSpace = THREE.SRGBColorSpace;

  const pbrSource = new THREE.MeshStandardMaterial({
    map: colorTex,
    normalMap: normalTex,
    roughnessMap: mrTex,
    metalnessMap: mrTex,
    roughness: 0.85,
    metalness: 0.9,
  });

  const calibratedPbr = prepareEquipmentPBRMaterial(pbrSource, dummyEnv, 8);
  assert.notEqual(calibratedPbr, pbrSource);
  assert.equal(pbrSource.envMap, null, 'Source cached material must never be mutated');
  assert.equal(calibratedPbr.envMap, dummyEnv);
  assert.equal(calibratedPbr.envMapIntensity, DEFAULT_EQUIPMENT_LIGHTING.environment.pbrEnvIntensity);
  assert.equal(calibratedPbr.roughness, 0.85, 'Preserve native roughness when PBR maps exist');
  assert.equal(calibratedPbr.metalness, 0.9, 'Preserve native metalness when PBR maps exist');
  assert.equal(calibratedPbr.normalMap, normalTex);
  assert.equal(calibratedPbr.roughnessMap, mrTex);
  assert.equal(colorTex.colorSpace, THREE.SRGBColorSpace);
  assert.equal(normalTex.colorSpace, THREE.NoColorSpace);
  assert.equal(mrTex.colorSpace, THREE.NoColorSpace);
  assert.equal(colorTex.anisotropy, 8);

  // Case B: Chalky untextured matte material (metallicFactor 0, roughnessFactor 0.9)
  const matteSource = new THREE.MeshStandardMaterial({
    map: new THREE.Texture(),
    metalness: 0,
    roughness: 0.9,
  });
  const calibratedMatte = prepareEquipmentPBRMaterial(matteSource, dummyEnv, 4);
  assert.notEqual(calibratedMatte, matteSource);
  assert.equal(matteSource.roughness, 0.9, 'Source matte material remains unmutated');
  assert.equal(matteSource.metalness, 0);
  assert.ok(
    calibratedMatte.roughness <= DEFAULT_EQUIPMENT_LIGHTING.matteCalibration.maxUntexturedRoughness
  );
  assert.ok(
    calibratedMatte.metalness >= DEFAULT_EQUIPMENT_LIGHTING.matteCalibration.minUntexturedMetalness
  );
  assert.equal(
    calibratedMatte.envMapIntensity,
    DEFAULT_EQUIPMENT_LIGHTING.environment.matteEnvIntensity
  );
  assert.equal(calibratedMatte.toneMapped, true);

  calibratedPbr.dispose();
  calibratedMatte.dispose();
  pbrSource.dispose();
  matteSource.dispose();
  dummyEnv.dispose();
  colorTex.dispose();
  normalTex.dispose();
  mrTex.dispose();
});
