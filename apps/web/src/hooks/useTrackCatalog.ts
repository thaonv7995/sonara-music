import { useCallback, useEffect, useRef, useState } from 'react';
import { type TrackCatalogOptions, type WebTrackItem, fetchTrackPage } from '../api/client.js';

const TRACKS_PER_PAGE = 50;
export const LIBRARY_PAGE_SIZE = 100;
const EMPTY_TRACKS: WebTrackItem[] = [];

type LoadMode = 'refresh' | 'more';

interface CatalogResult {
  query: string;
  options?: TrackCatalogOptions;
  requestedPage: number;
  limit: number;
  tracks: WebTrackItem[];
  total: number;
  hasMore: boolean;
}

export function useTrackCatalog(
  query: string,
  enabled: boolean,
  page?: number,
  options?: TrackCatalogOptions,
) {
  const [result, setResult] = useState<CatalogResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [failedLoad, setFailedLoad] = useState<LoadMode | null>(null);
  const catalog = useRef<{
    query: string;
    options?: TrackCatalogOptions;
    startPage: number;
    limit: number;
    paged: boolean;
    lastPage: number;
    hasMore: boolean;
    request: AbortController | null;
  } | null>(null);

  const load = useCallback(async (mode: LoadMode) => {
    const current = catalog.current;
    if (!current || (mode === 'more' && (!current.hasMore || current.request))) return;

    current.request?.abort();
    const request = new AbortController();
    current.request = request;
    setIsLoading(true);
    setFailedLoad(null);

    try {
      const firstPage = mode === 'refresh' ? current.startPage : current.lastPage + 1;
      const first = await fetchTrackPage(
        current.query,
        firstPage,
        current.limit,
        request.signal,
        current.options,
      );
      const lastPage =
        mode === 'refresh' && !current.paged
          ? Math.max(first.page, Math.min(current.lastPage, Math.ceil(first.total / first.limit)))
          : first.page;

      // Refresh the loaded range so inserts and deletes don't shift its page boundaries.
      const remaining = await Promise.all(
        Array.from({ length: lastPage - first.page }, (_, index) =>
          fetchTrackPage(
            current.query,
            first.page + index + 1,
            current.limit,
            request.signal,
            current.options,
          ),
        ),
      );
      if (request.signal.aborted) return;

      const loadedTracks = [first, ...remaining].flatMap((page) => page.items);
      const canLoadMore = !current.paged && lastPage * first.limit < first.total;
      current.lastPage = lastPage;
      current.hasMore = canLoadMore;
      setResult((previous) => {
        const next =
          mode === 'refresh' ? loadedTracks : [...(previous?.tracks ?? []), ...loadedTracks];
        return {
          query: current.query,
          options: current.options,
          requestedPage: current.startPage,
          limit: current.limit,
          tracks: [...new Map(next.map((track) => [track.id, track])).values()],
          total: first.total,
          hasMore: canLoadMore,
        };
      });
    } catch {
      if (!request.signal.aborted) {
        request.abort();
        setFailedLoad(mode);
      }
    } finally {
      if (catalog.current === current && current.request === request) {
        current.request = null;
        setIsLoading(false);
      }
    }
  }, []);

  const limit = page === undefined ? TRACKS_PER_PAGE : LIBRARY_PAGE_SIZE;

  useEffect(() => {
    setIsLoading(false);
    setFailedLoad(null);
    if (!enabled) {
      setResult(null);
      return;
    }

    catalog.current = {
      query,
      options,
      startPage: page ?? 1,
      limit,
      paged: page !== undefined,
      lastPage: 0,
      hasMore: false,
      request: null,
    };
    void load('refresh');
    return () => {
      catalog.current?.request?.abort();
      catalog.current = null;
    };
  }, [enabled, limit, load, options, page, query]);

  const refresh = useCallback(() => load('refresh'), [load]);
  const loadMore = useCallback(() => load('more'), [load]);
  const setTracks = (update: (tracks: WebTrackItem[]) => WebTrackItem[]) => {
    setResult((current) => (current ? { ...current, tracks: update(current.tracks) } : null));
  };
  const retry = () => {
    if (failedLoad) void load(failedLoad);
  };

  const activeResult =
    enabled && result?.query === query && result.options === options && result.limit === limit
      ? result
      : null;
  const requestedResult = activeResult?.requestedPage === (page ?? 1) ? activeResult : null;
  return {
    tracks: requestedResult?.tracks ?? EMPTY_TRACKS,
    total: activeResult?.total ?? null,
    hasResult: requestedResult !== null,
    hasMore: requestedResult?.hasMore ?? false,
    isLoading,
    failedLoad,
    setTracks,
    refresh,
    loadMore,
    retry,
  };
}
