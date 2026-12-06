// tests/modelLoader.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  __configureModelLoaderForTests,
  acquireModel,
  getModelLoadMetrics,
  getModelSnapshot,
  isModelCached,
  releaseModel,
  resolveModelUrl,
  retryModel,
  subscribeModel,
  USE_OPTIMIZED_MODELS,
} from '../src/lib/modelLoader';
import { deepSpaceMissions, landmarks } from '../src/data/landmarks';

function makeChunkedResponse(
  chunks: Uint8Array[],
  totalLengthHeader: string | null
): Response {
  let idx = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (idx < chunks.length) {
        controller.enqueue(chunks[idx++]);
      } else {
        controller.close();
      }
    },
  });
  const headers = new Headers();
  if (totalLengthHeader !== null) {
    headers.set('content-length', totalLengthHeader);
  }
  return new Response(stream, { status: 200, headers });
}

test('resolveModelUrl maps /models/ to /models/optimized/ and supports rollback toggle', () => {
  assert.equal(USE_OPTIMIZED_MODELS, true);
  assert.equal(
    resolveModelUrl('/models/lunar_lander_3d_model.glb', true),
    '/models/optimized/lunar_lander_3d_model.glb'
  );
  assert.equal(
    resolveModelUrl('/models/lunar_lander_3d_model.glb', false),
    '/models/lunar_lander_3d_model.glb'
  );
  assert.equal(resolveModelUrl('/other/asset.glb', true), '/other/asset.glb');
});

test('all landmark modelUrl files exist in both public/models and public/models/optimized', () => {
  const all = [...landmarks, ...deepSpaceMissions];
  const uniqueUrls = new Set(all.map((l) => l.modelUrl).filter(Boolean) as string[]);
  assert.equal(uniqueUrls.size, 12);

  for (const url of uniqueUrls) {
    const origPath = path.join('public', url.replace(/^\//, ''));
    const optPath = path.join('public', resolveModelUrl(url, true).replace(/^\//, ''));
    assert.equal(fs.existsSync(origPath), true, `Missing original GLB: ${origPath}`);
    assert.equal(fs.existsSync(optPath), true, `Missing optimized GLB: ${optPath}`);
    assert.ok(fs.statSync(optPath).size < fs.statSync(origPath).size);
  }
});

test('acquireModel deduplicates concurrent fetches, tracks real byte progress, and caches across switches', async () => {
  let fetchCount = 0;
  const progressEvents: Array<number | null> = [];
  const fakeGltf = { scene: {} } as unknown as GLTF;

  __configureModelLoaderForTests({
    clearCache: true,
    fetchImpl: async () => {
      fetchCount += 1;
      return makeChunkedResponse(
        [new Uint8Array(40_000), new Uint8Array(60_000)],
        '100000'
      );
    },
    parseImpl: async (buf) => {
      assert.equal(buf.byteLength, 100_000);
      return fakeGltf;
    },
  });

  const url = '/models/mars_spirit_rover.glb';
  const unsub = subscribeModel(url, () => {
    const s = getModelSnapshot(url);
    if (s && s.status === 'loading') {
      progressEvents.push(s.progress);
    }
  });

  // Two simultaneous callers for the same URL must share one fetch
  acquireModel(url);
  acquireModel(url);
  assert.equal(fetchCount, 1);

  await new Promise((r) => setTimeout(r, 30));

  const readySnap = getModelSnapshot(url)!;
  assert.equal(readySnap.status, 'ready');
  assert.equal(readySnap.loadedBytes, 100_000);
  assert.equal(readySnap.totalBytes, 100_000);
  assert.equal(readySnap.progress, 1);
  assert.equal(isModelCached(url), true);
  assert.ok(progressEvents.some((p) => p !== null && p > 0 && p < 1));

  // Releasing and re-acquiring (planet/mission switch) must reuse cache with zero new fetches
  releaseModel(url);
  releaseModel(url);
  acquireModel(url);
  assert.equal(fetchCount, 1);
  assert.equal(getModelLoadMetrics().length, 1);

  unsub();
  releaseModel(url);
  __configureModelLoaderForTests({ fetchImpl: null, parseImpl: null, clearCache: true });
});

test('missing Content-Length keeps progress null (never fake percentages)', async () => {
  const fakeGltf = { scene: {} } as unknown as GLTF;
  const seenLoadingProgress: Array<number | null> = [];

  __configureModelLoaderForTests({
    clearCache: true,
    fetchImpl: async () => makeChunkedResponse([new Uint8Array(40_000)], null),
    parseImpl: async () => fakeGltf,
  });

  const url = '/models/pioneer 10 spacecraft 3d model.glb';
  const unsub = subscribeModel(url, () => {
    const s = getModelSnapshot(url);
    if (s && s.status === 'loading') {
      seenLoadingProgress.push(s.progress);
    }
  });

  acquireModel(url);
  await new Promise((r) => setTimeout(r, 25));

  assert.ok(seenLoadingProgress.length > 0);
  assert.ok(seenLoadingProgress.every((p) => p === null));
  assert.equal(getModelSnapshot(url)?.status, 'ready');

  unsub();
  releaseModel(url);
  __configureModelLoaderForTests({ fetchImpl: null, parseImpl: null, clearCache: true });
});

test('releasing mid-load aborts in-flight fetch and retryModel recovers from errors', async () => {
  let aborted = false;
  let shouldFail = true;
  const fakeGltf = { scene: {} } as unknown as GLTF;

  __configureModelLoaderForTests({
    clearCache: true,
    fetchImpl: async (_url, init) => {
      if (init?.signal) {
        return new Response(
          new ReadableStream({
            start(controller) {
              init.signal!.addEventListener('abort', () => {
                aborted = true;
                try {
                  controller.close();
                } catch {
                  // ignore
                }
              });
            },
          }),
          { status: 200 }
        );
      }
      throw new Error('Unexpected missing signal');
    },
    parseImpl: async () => fakeGltf,
  });

  const abortUrl = '/models/viking_1_lander.glb';
  acquireModel(abortUrl);
  releaseModel(abortUrl);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(aborted, true);
  assert.equal(getModelSnapshot(abortUrl)?.status, 'idle');

  // Error + retry recovery
  __configureModelLoaderForTests({
    clearCache: true,
    fetchImpl: async () => {
      if (shouldFail) {
        return new Response(null, { status: 503, statusText: 'Service Unavailable' });
      }
      return makeChunkedResponse([new Uint8Array(1024)], '1024');
    },
    parseImpl: async () => fakeGltf,
  });

  const errUrl = '/models/satellite 3d model.glb';
  acquireModel(errUrl);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(getModelSnapshot(errUrl)?.status, 'error');

  shouldFail = false;
  retryModel(errUrl);
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(getModelSnapshot(errUrl)?.status, 'ready');

  releaseModel(errUrl);
  __configureModelLoaderForTests({ fetchImpl: null, parseImpl: null, clearCache: true });
});
