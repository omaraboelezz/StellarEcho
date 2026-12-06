// src/lib/hologramShader.ts
//
// High-performance, single-pass custom GLSL shaders & PBR material extension for the
// Futuristic NASA Holographic Equipment Visualization:
//  1. applyEquipmentHologramShader - Extends native PBR MeshStandardMaterial via onBeforeCompile so
//                                  physical & cinematic views get full ACES Filmic + Linear->sRGB
//                                  PBR lighting, normal/roughness/metalness maps, Space-Studio IBL
//                                  reflections, subtle cool-blue space rim, and smooth transitions into
//                                  the single-pass derivative wireframe + Fresnel hologram in one draw call.
//  2. VolumetricConeMaterial     - Soft volumetric upward light cone underneath the hologram.
//  3. HologramPedestalMaterial   - High-contrast emitter base with rotating telemetry rings.
//  4. HologramScanPlaneMaterial  - Glowing horizontal laser scan plane that sweeps vertically
//                                  through the 3D equipment model during materialization & scans.

import * as THREE from 'three';

export type HologramDisplayMode = 'hologram' | 'hybrid' | 'physical';

export interface EquipmentHologramUniforms {
  uTime: { value: number };
  uHoloMix: { value: number }; // 0 = physical PBR model, 1 = hologram active
  uScanProgress: { value: number }; // 0..1.35 vertical materialization laser sweep
  uWireframeBoost: { value: number }; // 1.0 default, 0.48 in hybrid mode
  uMinY: { value: number };
  uMaxY: { value: number };
  uMeshToRoot: { value: THREE.Matrix4 };
  uCyanPrimary: { value: THREE.Color };
  uBlueDeep: { value: THREE.Color };
  uWhiteCore: { value: THREE.Color };
  uRimColor: { value: THREE.Color };
  uRimStrength: { value: number };
  uRimPower: { value: number };
}

export interface ApplyEquipmentHologramOptions {
  minY: number;
  maxY: number;
  meshToRoot: THREE.Matrix4;
  rimColor?: string;
  rimStrength?: number;
  rimPower?: number;
}

const HOLO_VERT_PARS = /* glsl */ `
  varying float vHoloNormY;
  varying vec3 vHoloRootPos;
  uniform float uHoloMix;
  uniform float uScanProgress;
  uniform float uMinY;
  uniform float uMaxY;
  uniform mat4 uMeshToRoot;
`;

const HOLO_VERT_BEGIN = /* glsl */ `
  vec4 holoRootSpace = uMeshToRoot * vec4(transformed, 1.0);
  float holoSpan = max(0.001, uMaxY - uMinY);
  vHoloNormY = clamp((holoRootSpace.y - uMinY) / holoSpan, 0.0, 1.0);
  vHoloRootPos = holoRootSpace.xyz / holoSpan;

  float holoLaserDist = abs(vHoloNormY - uScanProgress);
  float holoScanPulse = smoothstep(0.085, 0.0, holoLaserDist) * step(uScanProgress, 1.15) * uHoloMix;
  transformed += normalize(objectNormal) * (holoScanPulse * 0.01);
`;

const HOLO_FRAG_PARS = /* glsl */ `
  varying float vHoloNormY;
  varying vec3 vHoloRootPos;
  uniform float uTime;
  uniform float uHoloMix;
  uniform float uScanProgress;
  uniform float uWireframeBoost;
  uniform vec3 uCyanPrimary;
  uniform vec3 uBlueDeep;
  uniform vec3 uWhiteCore;
  uniform vec3 uRimColor;
  uniform float uRimStrength;
  uniform float uRimPower;
`;

const HOLO_FRAG_COMPOSE = /* glsl */ `
  vec3 holoN = normalize(normal);
  vec3 holoV = normalize(vViewPosition);
  float holoNdotV = clamp(abs(dot(holoN, holoV)), 0.0, 1.0);

  // Subtle cool-blue space rim light on the physical PBR silhouette
  float holoPhysRim = pow(1.0 - holoNdotV, uRimPower);
  float holoRimWeight = mix(0.65, 1.15, clamp(metalnessFactor + (1.0 - roughnessFactor) * 0.4, 0.0, 1.0));
  outgoingLight += uRimColor * holoPhysRim * uRimStrength * holoRimWeight * (1.0 - uHoloMix);

  if (uHoloMix > 0.001) {
    // Preserve original surface details via linear albedo luminance
    float holoTexLum = pow(clamp(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0), 0.55);
    float holoDetailSignal = clamp(holoTexLum * 0.85 + (1.0 - holoNdotV) * 0.38, 0.14, 1.0);

    // Fresnel silhouette glow
    float holoFresnel = pow(1.0 - holoNdotV, 1.75);
    float holoOuterRim = pow(1.0 - holoNdotV, 3.2);

    // Single-pass Anti-Aliased Holographic Wireframe Lattice & Geometric Crease Detection
    vec3 holoLatticeCoord = vHoloRootPos * 36.0;
    vec3 holoDLattice = max(fwidth(holoLatticeCoord), vec3(0.0001));
    vec3 holoLatticeDist = abs(fract(holoLatticeCoord - 0.5) - 0.5) / holoDLattice;
    float holoMinLattice = min(holoLatticeDist.x, min(holoLatticeDist.y, holoLatticeDist.z));
    float holoWireLattice = 1.0 - smoothstep(0.0, 1.35, holoMinLattice);

    float holoNormalCrease = clamp(length(fwidth(holoN)) * 2.2, 0.0, 1.0);
    float holoWireSignal = clamp(holoWireLattice * 0.58 + holoNormalCrease * 0.82, 0.0, 1.0) * uWireframeBoost;

    // Multi-frequency vertical scanning lines
    float holoFineScan = sin(vHoloNormY * 160.0 - uTime * 5.8) * 0.5 + 0.5;
    holoFineScan = smoothstep(0.22, 0.92, holoFineScan);
    float holoBandScan = sin(vHoloNormY * 22.0 - uTime * 2.35) * 0.5 + 0.5;

    // Periodic deep-scan laser sheet sweeping bottom to top
    float holoSweepPos = fract(uTime * 0.28);
    float holoSweepBeam = smoothstep(0.085, 0.0, abs(vHoloNormY - holoSweepPos));
    float holoSweepTrail = smoothstep(0.22, 0.0, holoSweepPos - vHoloNormY) * step(vHoloNormY, holoSweepPos) * 0.36;

    // Organic holographic energy flicker
    float holoFlicker = 0.94 + 0.06 * sin(uTime * 16.0 + sin(uTime * 6.3) * 2.5);

    vec3 holoCore = mix(uBlueDeep, uCyanPrimary, clamp(holoDetailSignal * 0.72 + holoBandScan * 0.28, 0.0, 1.0));
    vec3 holoCol = holoCore * (0.5 + holoDetailSignal * 0.65);

    holoCol += uCyanPrimary * (holoFresnel * 1.3 + holoFineScan * 0.24 + holoWireSignal * 0.88 + holoSweepTrail);
    holoCol += uWhiteCore * (holoOuterRim * 0.72 + holoSweepBeam * 0.96 + holoWireSignal * holoSweepBeam * 0.75);
    holoCol *= holoFlicker * 1.15;

    // In Hybrid mode (uWireframeBoost < 0.6), blend rich PBR spacecraft lighting into hologram
    if (uWireframeBoost < 0.6) {
      holoCol = mix(holoCol, outgoingLight * 1.05 + uCyanPrimary * 0.22, 0.54);
    }

    // Activation Materialization Scan Wave
    float holoScanFront = smoothstep(uScanProgress - 0.05, uScanProgress + 0.02, vHoloNormY);
    float holoLaserLine = smoothstep(0.068, 0.0, abs(vHoloNormY - uScanProgress)) * step(uScanProgress, 1.18);

    float holoAlpha = clamp(
      0.44 + holoFresnel * 0.44 + holoWireSignal * 0.32 + holoFineScan * 0.08 + holoSweepBeam * 0.34 + holoLaserLine * 0.55,
      0.38,
      0.96
    );

    float holoEffective = uHoloMix * (1.0 - holoScanFront * 0.88);
    outgoingLight = mix(outgoingLight, holoCol, holoEffective);
    outgoingLight += (uCyanPrimary * 0.95 + uWhiteCore * 1.2) * holoLaserLine * uHoloMix;

    diffuseColor.a = mix(diffuseColor.a, holoAlpha, holoEffective);
  }
`;

/**
 * Extends a cloned MeshStandardMaterial with physical space rim lighting and the single-pass
 * holographic wireframe/scanline transition, preserving native PBR lighting, tone mapping, and sRGB output.
 */
export function applyEquipmentHologramShader(
  material: THREE.MeshStandardMaterial,
  opts: ApplyEquipmentHologramOptions
): EquipmentHologramUniforms {
  const uniforms: EquipmentHologramUniforms = {
    uTime: { value: 0 },
    uHoloMix: { value: 0 },
    uScanProgress: { value: 0 },
    uWireframeBoost: { value: 1.0 },
    uMinY: { value: opts.minY },
    uMaxY: { value: opts.maxY },
    uMeshToRoot: { value: opts.meshToRoot.clone() },
    uCyanPrimary: { value: new THREE.Color('#00f0ff') },
    uBlueDeep: { value: new THREE.Color('#0058d6') },
    uWhiteCore: { value: new THREE.Color('#dffbff') },
    uRimColor: { value: new THREE.Color(opts.rimColor ?? '#58a6ff') },
    uRimStrength: { value: opts.rimStrength ?? 0.18 },
    uRimPower: { value: opts.rimPower ?? 3.2 },
  };

  material.customProgramCacheKey = () => 'stellarecho-equipment-pbr-holo-v1';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${HOLO_VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${HOLO_VERT_BEGIN}`);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <clipping_planes_pars_fragment>',
        `#include <clipping_planes_pars_fragment>\n${HOLO_FRAG_PARS}`
      )
      .replace('#include <opaque_fragment>', `${HOLO_FRAG_COMPOSE}\n#include <opaque_fragment>`);
  };
  material.needsUpdate = true;

  return uniforms;
}

// ---------------------------------------------------------------------------------------------
// Horizontal Laser Scan Plane Disc Shader (glides vertically across the 3D model during scans)
// ---------------------------------------------------------------------------------------------
const SCAN_PLANE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SCAN_PLANE_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColorCyan;

  void main() {
    if (uOpacity <= 0.01) discard;
    float r = length(vUv);
    if (r > 1.0) discard;

    // Fine holographic Cartesian grid inside the scan disc
    vec2 grid = abs(fract(vUv * 12.0 - 0.5) - 0.5) / 0.06;
    float gridLine = 1.0 - min(min(grid.x, grid.y), 1.0);

    float outerRing = smoothstep(0.04, 0.0, abs(r - 0.92));
    float innerRing = smoothstep(0.025, 0.0, abs(r - 0.55));
    float radialFade = smoothstep(1.0, 0.2, r);

    float pattern = outerRing * 0.95 + innerRing * 0.55 + gridLine * radialFade * 0.45 + radialFade * 0.18;
    vec3 col = mix(uColorCyan, vec3(0.9, 1.0, 1.0), outerRing * 0.7 + gridLine * 0.3);

    gl_FragColor = vec4(col, clamp(pattern * uOpacity, 0.0, 0.85));
  }
`;

export function createHologramScanPlaneMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColorCyan: { value: new THREE.Color('#00f5ff') },
    },
    vertexShader: SCAN_PLANE_VERTEX,
    fragmentShader: SCAN_PLANE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

// ---------------------------------------------------------------------------------------------
// Volumetric Upward Projection Cone Shader (underneath the hologram)
// ---------------------------------------------------------------------------------------------
const VOLUMETRIC_CONE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPosition;

  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = -mvPosition.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const VOLUMETRIC_CONE_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPosition;

  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColorCyan;
  uniform vec3 uColorBlue;

  void main() {
    if (uIntensity <= 0.01) discard;

    // Soft radial edge feathering so the cone looks like a soft volumetric light beam
    vec3 V = normalize(vViewPosition);
    float edgeSoftness = pow(abs(dot(normalize(vNormalView), V)), 1.35);

    // Vertical falloff: brightest at the projector base (vUv.y = 0), fading softly upward (vUv.y = 1)
    float verticalFade = pow(1.0 - clamp(vUv.y, 0.0, 1.0), 1.55);

    // Animated upward-streaming projection rays & scan ripples
    float angle = vUv.x * 6.2831853;
    float rays = sin(angle * 14.0 + uTime * 1.4) * 0.5 + 0.5;
    float rays2 = sin(angle * 7.0 - uTime * 0.9) * 0.5 + 0.5;
    float upwardWave = sin(vUv.y * 28.0 - uTime * 4.5) * 0.5 + 0.5;

    float beamPattern = 0.58 + rays * 0.25 + rays2 * 0.12 + upwardWave * 0.14;
    vec3 col = mix(uColorBlue, uColorCyan, (1.0 - vUv.y) * 0.72 + upwardWave * 0.28);

    float alpha = verticalFade * (0.32 + edgeSoftness * 0.68) * beamPattern * 0.52 * uIntensity;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
  }
`;

export function createVolumetricConeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColorCyan: { value: new THREE.Color('#00f2ff') },
      uColorBlue: { value: new THREE.Color('#0062ff') },
    },
    vertexShader: VOLUMETRIC_CONE_VERTEX,
    fragmentShader: VOLUMETRIC_CONE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

// ---------------------------------------------------------------------------------------------
// Holographic Emitter Pedestal Disc Shader (Concentric rings + telemetry ticks + dark contrast well)
// ---------------------------------------------------------------------------------------------
const PEDESTAL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0; // -1..1
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PEDESTAL_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColorCyan;
  uniform vec3 uColorBlue;

  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;

    float angle = atan(vUv.y, vUv.x);

    // 1. Soft dark contrast well underneath the hologram so bright sunlit planetary surfaces
    //    never wash out the cyan holographic glow
    float darkWell = smoothstep(1.0, 0.16, r) * 0.82 * clamp(uIntensity, 0.25, 1.0);

    // 2. Central glowing emitter core lens
    float coreGlow = exp(-r * r * 13.0) * 0.98;

    // 3. Concentric holographic rings
    float ringInner = smoothstep(0.022, 0.0, abs(r - 0.28));
    float ringMid = smoothstep(0.018, 0.0, abs(r - 0.52));
    float ringOuter = smoothstep(0.016, 0.0, abs(r - 0.78));

    // 4. Rotating radar segments & degree ticks
    float seg1 = step(0.15, sin(angle * 8.0 + uTime * 1.4));
    float seg2 = step(0.0, sin(angle * 24.0 - uTime * 0.9));
    float tickBand = smoothstep(0.045, 0.0, abs(r - 0.65)) * step(0.65, sin(angle * 36.0 + uTime * 0.6));

    // Radial energy pulse expanding from center
    float pulseR = fract(uTime * 0.45) * 0.88;
    float pulseRing = smoothstep(0.04, 0.0, abs(r - pulseR)) * (1.0 - pulseR);

    float holoPattern =
      coreGlow +
      ringInner * 0.88 +
      ringMid * seg1 * 0.92 +
      ringOuter * seg2 * 0.78 +
      tickBand * 0.68 +
      pulseRing * 0.58;

    vec3 emitterCol = mix(uColorBlue, uColorCyan, clamp(coreGlow + ringInner + pulseRing, 0.0, 1.0));
    emitterCol += vec3(0.85, 0.98, 1.0) * (coreGlow * 0.68 + ringInner * 0.38);

    // Combine dark contrast well with bright cyan emitter pattern
    vec3 darkBg = vec3(0.006, 0.022, 0.058);
    float glowStrength = clamp(holoPattern * uIntensity, 0.0, 1.0);
    vec3 finalCol = mix(darkBg, emitterCol, glowStrength);
    float finalAlpha = clamp(max(darkWell, glowStrength * 0.96), 0.0, 0.96);

    gl_FragColor = vec4(finalCol, finalAlpha);
  }
`;

export function createHologramPedestalMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.35 },
      uColorCyan: { value: new THREE.Color('#00f2ff') },
      uColorBlue: { value: new THREE.Color('#0066ff') },
    },
    vertexShader: PEDESTAL_VERTEX,
    fragmentShader: PEDESTAL_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}
