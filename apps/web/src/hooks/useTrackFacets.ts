import { useCallback, useEffect, useRef, useState } from 'react';
import { type TrackFacets, apiFetch } from '../api/client.js';

export function useTrackFacets(enabled: boolean) {
  const [facets, setFacets] = useState<TrackFacets | null>(null);
  const [failed, setFailed] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;
    setFailed(false);
    try {
      const result = await apiFetch<TrackFacets>('/api/v2/tracks/facets', {
        signal: request.signal,
      });
      if (!request.signal.aborted) setFacets(result);
    } catch {
      if (!request.signal.aborted) setFailed(true);
    }
  }, [enabled]);

  useEffect(() => {
    if (enabled) void refresh();
    else {
      setFacets(null);
      setFailed(false);
    }
    return () => activeRequest.current?.abort();
  }, [enabled, refresh]);

  return { facets, failed, refresh };
}
