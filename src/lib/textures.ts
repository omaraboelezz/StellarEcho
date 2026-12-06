// src/lib/textures.ts
//
// Texture quality management.
//
//  * LOW tier (2K) textures are loaded up-front through useLoader (Suspense) so the whole
//    system appears at once.
//  * HIGH tier (8K) textures are streamed only for the body the user is focused on. They are
//    decoded off the main thread (ImageBitmap), uploaded to the GPU once the camera fly-in
//    settles (so the camera transition never stutters on a 134MB GPU upload), shared between
//    consumers, and disposed a while after nobody needs them anymore.
//
// Every texture gets full mip-mapping + the maximum anisotropic filtering the GPU supports,
// which is what keeps surfaces crisp at grazing angles and while zooming.
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { getDeviceQualityProfile } from './deviceQuality';

const HIGH_RES_DISPOSE_DELAY_MS = 30000;
const HIGH_RES_SETTLE_DELAY_MS = 1850; // wait for the 1.8s camera fly-in to finish before GPU upload

export function configureTexture(tex: THREE.Texture, gl: THREE.WebGLRenderer, isColor: boolean) {
  const colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  const quality = getDeviceQualityProfile();
  const anisotropy = Math.min(gl.capabilities.getMaxAnisotropy(), quality.maxAnisotropy);
  if (tex.colorSpace === colorSpace && tex.anisotropy === anisotropy) return tex;
  tex.colorSpace = colorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  // longitude wraps around the sphere, so repeat horizontally to avoid a seam at the mip edges
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function supportsHighRes(gl: THREE.WebGLRenderer) {
  const quality = getDeviceQualityProfile();
  if (!quality.allowHighResTextures) return false;
  if (typeof window !== 'undefined' && window.innerWidth <= 820) return false;
  return gl.capabilities.maxTextureSize >= 8192;
}

interface Entry {
  promise: Promise<THREE.Texture>;
  texture: THREE.Texture | null;
  refs: number;
  timer: ReturnType<typeof setTimeout> | null;
  controller: AbortController | null;
}

const cache = new Map<string, Entry>();

function getHighResTargetWidth(gl: THREE.WebGLRenderer): number {
  const maxTex = gl.capabilities.maxTextureSize || 4096;
  if (typeof window === 'undefined') return 0;
  const effectivePixels = window.innerWidth * Math.min(window.devicePixelRatio || 1, 2);
  // Displays <= 2560px wide cannot resolve 8K pixels on a sphere; 4K cuts VRAM from 134MB -> 33MB.
  if (effectivePixels <= 2560) {
    return Math.min(4096, maxTex);
  }
  return maxTex < 8192 ? maxTex : 0;
}

async function loadHighRes(
  url: string,
  gl: THREE.WebGLRenderer,
  isColor: boolean,
  signal: AbortSignal
): Promise<THREE.Texture> {
  if (typeof createImageBitmap !== 'undefined' && typeof fetch !== 'undefined') {
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} loading texture ${url}`);
    }
    const blob = await res.blob();
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const targetWidth = getHighResTargetWidth(gl);
    const bitmapOptions: ImageBitmapOptions = {
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
      ...(targetWidth > 0
        ? {
            resizeWidth: targetWidth,
            resizeHeight: Math.round(targetWidth / 2),
            resizeQuality: 'medium',
          }
        : {}),
    };
    const bitmap = await createImageBitmap(blob, bitmapOptions);
    if (signal.aborted) {
      bitmap.close();
      throw new DOMException('Aborted', 'AbortError');
    }
    const tex = new THREE.Texture(bitmap as unknown as HTMLImageElement);
    tex.flipY = false;
    configureTexture(tex, gl, isColor);
    tex.needsUpdate = true;
    gl.initTexture(tex);
    return tex;
  }

  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    new THREE.ImageLoader().load(
      url,
      (image) => {
        signal.removeEventListener('abort', onAbort);
        const tex = new THREE.Texture(image);
        tex.flipY = true;
        configureTexture(tex, gl, isColor);
        tex.needsUpdate = true;
        gl.initTexture(tex);
        resolve(tex);
      },
      undefined,
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function acquire(url: string, gl: THREE.WebGLRenderer, isColor: boolean) {
  let e = cache.get(url);
  if (!e) {
    const controller = new AbortController();
    const entry: Entry = { promise: null!, texture: null, refs: 0, timer: null, controller };
    entry.promise = loadHighRes(url, gl, isColor, controller.signal).then((t) => {
      entry.texture = t;
      entry.controller = null;
      return t;
    });
    entry.promise.catch(() => {
      if (cache.get(url) === entry) {
        cache.delete(url);
      }
    });
    cache.set(url, entry);
    e = entry;
  }
  e.refs++;
  if (e.timer) {
    clearTimeout(e.timer);
    e.timer = null;
  }
  return e.promise;
}

function release(url: string) {
  const e = cache.get(url);
  if (!e) return;
  e.refs = Math.max(0, e.refs - 1);
  if (e.refs === 0) {
    if (!e.texture && e.controller) {
      e.controller.abort();
      cache.delete(url);
      return;
    }
    if (!e.timer) {
      e.timer = setTimeout(() => {
        if (e.refs > 0) return;
        cache.delete(url);
        if (e.texture) {
          const img = e.texture.image as unknown;
          e.texture.dispose();
          if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) img.close();
        }
      }, HIGH_RES_DISPOSE_DELAY_MS);
    }
  }
}

/**
 * Streams a high-resolution texture while `enabled` is true. If not already cached on the GPU,
 * waits for the camera fly-to animation to finish before uploading to the GPU so the transition
 * never drops a frame.
 */
export function useHighResTexture(url: string | undefined, enabled: boolean, isColor = true) {
  const gl = useThree((s) => s.gl);
  const [tex, setTex] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    if (!enabled || !url || !supportsHighRes(gl)) return;
    let alive = true;
    let acquired = false;

    const existing = cache.get(url);
    const delay = existing?.texture ? 0 : HIGH_RES_SETTLE_DELAY_MS;

    const timer = setTimeout(() => {
      if (!alive) return;
      acquired = true;
      acquire(url, gl, isColor)
        .then((t) => alive && setTex(t))
        .catch((err) => {
          if ((err as { name?: string })?.name !== 'AbortError') {
            console.warn('[textures] high-res load failed:', url, err);
          }
        });
    }, delay);

    return () => {
      alive = false;
      clearTimeout(timer);
      setTex(null);
      if (acquired) release(url);
    };
  }, [url, enabled, gl, isColor]);

  return tex;
}
