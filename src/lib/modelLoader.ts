// src/lib/modelLoader.ts
//
// Intelligent, deduplicated 3D GLB model loading manager:
// - Resolves optimized Meshopt + WebP models in `/models/optimized/` with a 1-line rollback toggle.
// - Configures a singleton GLTFLoader with local MeshoptDecoder + local DRACOLoader (`/draco/`).
// - Streams download bytes with real Content-Length progress (never fake percentages).
// - Deduplicates concurrent requests by original URL and caches decoded GLTF scenes.
// - Cancels in-flight network fetches via AbortController if all consumers unmount mid-load.

import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { getDeviceQualityProfile } from './deviceQuality';

/**
 * Rollback flag: flip to `false` to load original uncompressed `/models/*.glb` directly
 * without modifying any landmark definitions.
 */
export const USE_OPTIMIZED_MODELS = true;

export type ModelLoadStatus = 'idle' | 'loading' | 'decoding' | 'ready' | 'error';

export interface ModelLoadSnapshot {
  url: string;
  resolvedUrl: string;
  status: ModelLoadStatus;
  loadedBytes: number;
  totalBytes: number | null;
  /** Real 0..1 download progress when Content-Length is known; null otherwise (never fake). */
  progress: number | null;
  downloadMs: number | null;
  decodeMs: number | null;
  error: string | null;
  gltf: GLTF | null;
}

export interface ModelLoadMetric {
  url: string;
  resolvedUrl: string;
  status: ModelLoadStatus;
  loadedBytes: number;
  totalBytes: number | null;
  downloadMs: number | null;
  decodeMs: number | null;
}

export type FetchLike = (
  input: string,
  init?: { signal?: AbortSignal }
) => Promise<Response>;

export type ParseGltfLike = (
  buffer: ArrayBuffer,
  resourcePath: string
) => Promise<GLTF>;

interface CacheEntry {
  snapshot: ModelLoadSnapshot;
  activeConsumers: number;
  controller: AbortController | null;
  listeners: Set<() => void>;
}

const cache = new Map<string, CacheEntry>();
const idleSnapshots = new Map<string, ModelLoadSnapshot>();

let sharedGltfLoader: GLTFLoader | null = null;
let customFetchImpl: FetchLike | null = null;
let customParseImpl: ParseGltfLike | null = null;

/** Maps `/models/<file>.glb` -> `/models/optimized/<file>.glb` when `useOptimized` is enabled. */
export function resolveModelUrl(originalUrl: string, useOptimized = USE_OPTIMIZED_MODELS): string {
  if (!useOptimized) return originalUrl;
  if (originalUrl.startsWith('/models/') && !originalUrl.startsWith('/models/optimized/')) {
    return `/models/optimized/${originalUrl.slice('/models/'.length)}`;
  }
  return originalUrl;
}

function getSharedGltfLoader(): GLTFLoader {
  if (sharedGltfLoader) return sharedGltfLoader;
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);
  sharedGltfLoader = loader;
  return loader;
}

async function parseGltfBuffer(buffer: ArrayBuffer, resolvedUrl: string): Promise<GLTF> {
  const lastSlash = resolvedUrl.lastIndexOf('/');
  const resourcePath = lastSlash >= 0 ? resolvedUrl.slice(0, lastSlash + 1) : '/';
  if (customParseImpl) {
    return customParseImpl(buffer, resourcePath);
  }
  const loader = getSharedGltfLoader();
  return new Promise<GLTF>((resolve, reject) => {
    loader.parse(buffer, resourcePath, resolve, (err) => {
      reject(err instanceof Error ? err : new Error(String(err)));
    });
  });
}

function createIdleSnapshot(url: string): ModelLoadSnapshot {
  let cached = idleSnapshots.get(url);
  if (!cached) {
    cached = {
      url,
      resolvedUrl: resolveModelUrl(url),
      status: 'idle',
      loadedBytes: 0,
      totalBytes: null,
      progress: null,
      downloadMs: null,
      decodeMs: null,
      error: null,
      gltf: null,
    };
    idleSnapshots.set(url, cached);
  }
  return cached;
}

function getOrCreateEntry(url: string): CacheEntry {
  let entry = cache.get(url);
  if (!entry) {
    entry = {
      snapshot: { ...createIdleSnapshot(url) },
      activeConsumers: 0,
      controller: null,
      listeners: new Set(),
    };
    cache.set(url, entry);
  }
  return entry;
}

function updateSnapshot(entry: CacheEntry, patch: Partial<ModelLoadSnapshot>) {
  entry.snapshot = { ...entry.snapshot, ...patch };
  for (const listener of entry.listeners) {
    listener();
  }
}

async function readStreamWithProgress(
  response: Response,
  signal: AbortSignal,
  onProgress: (loadedBytes: number, totalBytes: number | null) => void
): Promise<ArrayBuffer> {
  const contentLengthHeader = response.headers.get('content-length');
  const parsedLength = contentLengthHeader ? Number(contentLengthHeader) : NaN;
  const totalBytes = Number.isFinite(parsedLength) && parsedLength > 0 ? parsedLength : null;

  if (!response.body || typeof response.body.getReader !== 'function') {
    const buffer = await response.arrayBuffer();
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    onProgress(buffer.byteLength, totalBytes ?? buffer.byteLength);
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;
  let lastNotifiedBytes = 0;

  onProgress(0, totalBytes);

  try {
    while (true) {
      if (signal.aborted) {
        await reader.cancel().catch(() => {});
        throw new DOMException('Aborted', 'AbortError');
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        loadedBytes += value.byteLength;
        // Throttle UI progress notifications to ~32 KB increments (or final chunk)
        if (
          loadedBytes - lastNotifiedBytes >= 32_768 ||
          (totalBytes !== null && loadedBytes >= totalBytes)
        ) {
          lastNotifiedBytes = loadedBytes;
          onProgress(loadedBytes, totalBytes);
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  onProgress(loadedBytes, totalBytes);

  const combined = new Uint8Array(loadedBytes);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    combined.set(chunks[i], offset);
    offset += chunks[i].byteLength;
  }
  return combined.buffer;
}

function startDownload(entry: CacheEntry) {
  const { url } = entry.snapshot;
  const resolvedUrl = resolveModelUrl(url);
  const controller = new AbortController();
  entry.controller = controller;

  updateSnapshot(entry, {
    resolvedUrl,
    status: 'loading',
    loadedBytes: 0,
    totalBytes: null,
    progress: null,
    downloadMs: null,
    decodeMs: null,
    error: null,
  });

  const fetchFn: FetchLike = customFetchImpl ?? ((input, init) => fetch(input, init));
  const downloadStart = performance.now();

  void (async () => {
    try {
      const response = await fetchFn(resolvedUrl, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} (${response.statusText || 'Failed to load'})`);
      }

      const buffer = await readStreamWithProgress(
        response,
        controller.signal,
        (loadedBytes, totalBytes) => {
          if (entry.controller !== controller || controller.signal.aborted) return;
          updateSnapshot(entry, {
            loadedBytes,
            totalBytes,
            progress:
              totalBytes !== null && totalBytes > 0
                ? Math.min(1, Math.max(0, loadedBytes / totalBytes))
                : null,
          });
        }
      );

      if (entry.controller !== controller || controller.signal.aborted) return;
      const downloadMs = Math.round(performance.now() - downloadStart);

      updateSnapshot(entry, {
        status: 'decoding',
        downloadMs,
        progress: 1,
      });

      const decodeStart = performance.now();
      const gltf = await parseGltfBuffer(buffer, resolvedUrl);
      const decodeMs = Math.round(performance.now() - decodeStart);

      if (entry.controller !== controller || controller.signal.aborted) return;

      entry.controller = null;
      updateSnapshot(entry, {
        status: 'ready',
        decodeMs,
        gltf,
        error: null,
      });
    } catch (err) {
      if (controller.signal.aborted || (err as { name?: string })?.name === 'AbortError') {
        if (entry.controller === controller) {
          entry.controller = null;
          updateSnapshot(entry, {
            status: 'idle',
            loadedBytes: 0,
            totalBytes: null,
            progress: null,
            error: null,
          });
        }
        return;
      }

      if (entry.controller === controller) {
        entry.controller = null;
        const message = err instanceof Error ? err.message : 'Failed to load 3D model';
        updateSnapshot(entry, {
          status: 'error',
          error: message,
        });
      }
    }
  })();
}

/**
 * Acquires a model for an active 3D view. Deduplicates concurrent loads and caches ready scenes.
 * Call `releaseModel(url)` in effect cleanup so unneeded in-flight network transfers abort cleanly.
 */
export function acquireModel(url: string): ModelLoadSnapshot {
  const entry = getOrCreateEntry(url);
  entry.activeConsumers += 1;

  if (entry.snapshot.status === 'idle') {
    startDownload(entry);
  }
  return entry.snapshot;
}

/** Releases an active consumer. Aborts in-flight network transfers if no consumer remains. */
export function releaseModel(url: string): void {
  const entry = cache.get(url);
  if (!entry) return;
  entry.activeConsumers = Math.max(0, entry.activeConsumers - 1);

  if (entry.activeConsumers === 0 && entry.controller && entry.snapshot.status === 'loading') {
    entry.controller.abort();
  }
}

/** Retries a failed model load (or ensures a pending/idle load starts). */
export function retryModel(url: string): void {
  const entry = getOrCreateEntry(url);
  if (entry.controller) {
    entry.controller.abort();
    entry.controller = null;
  }
  startDownload(entry);
}

/** Optional low-priority prewarm for a single specific mission URL (never a whole planet batch). */
export function preloadSingleModel(url: string): void {
  if (!getDeviceQualityProfile().allowHoverPreload) return;
  const entry = getOrCreateEntry(url);
  if (entry.snapshot.status === 'idle') {
    startDownload(entry);
  }
}

export function isModelCached(url: string | undefined): boolean {
  if (!url) return false;
  return cache.get(url)?.snapshot.status === 'ready';
}

export function getModelSnapshot(url: string | undefined): ModelLoadSnapshot | null {
  if (!url) return null;
  return cache.get(url)?.snapshot ?? createIdleSnapshot(url);
}

export function subscribeModel(url: string, listener: () => void): () => void {
  const entry = getOrCreateEntry(url);
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
  };
}

export function getModelLoadMetrics(): ModelLoadMetric[] {
  const out: ModelLoadMetric[] = [];
  for (const entry of cache.values()) {
    const s = entry.snapshot;
    out.push({
      url: s.url,
      resolvedUrl: s.resolvedUrl,
      status: s.status,
      loadedBytes: s.loadedBytes,
      totalBytes: s.totalBytes,
      downloadMs: s.downloadMs,
      decodeMs: s.decodeMs,
    });
  }
  return out;
}

/** Testing hooks for deterministic unit verification without browser WebGL/network dependencies. */
export function __configureModelLoaderForTests(opts?: {
  fetchImpl?: FetchLike | null;
  parseImpl?: ParseGltfLike | null;
  clearCache?: boolean;
}) {
  if (opts && 'fetchImpl' in opts) {
    customFetchImpl = opts.fetchImpl ?? null;
  }
  if (opts && 'parseImpl' in opts) {
    customParseImpl = opts.parseImpl ?? null;
  }
  if (opts?.clearCache) {
    for (const entry of cache.values()) {
      entry.controller?.abort();
    }
    cache.clear();
  }
}
