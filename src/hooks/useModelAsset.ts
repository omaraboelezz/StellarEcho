// src/hooks/useModelAsset.ts
// Subscribes to `modelLoader` for a single GLB asset and manages acquire/release lifecycle.

import { useCallback, useEffect, useState } from 'react';
import {
  acquireModel,
  getModelSnapshot,
  releaseModel,
  retryModel,
  subscribeModel,
  type ModelLoadSnapshot,
} from '../lib/modelLoader';

export function useModelAsset(url: string | undefined, enabled: boolean) {
  const [snapshot, setSnapshot] = useState<ModelLoadSnapshot | null>(() =>
    getModelSnapshot(url)
  );

  useEffect(() => {
    if (!url) {
      setSnapshot(null);
      return undefined;
    }

    const sync = () => {
      setSnapshot(getModelSnapshot(url));
    };

    const unsubscribe = subscribeModel(url, sync);
    if (enabled) {
      acquireModel(url);
    }
    sync();

    return () => {
      unsubscribe();
      if (enabled) {
        releaseModel(url);
      }
    };
  }, [url, enabled]);

  const retry = useCallback(() => {
    if (url) {
      retryModel(url);
    }
  }, [url]);

  return { snapshot, retry };
}
