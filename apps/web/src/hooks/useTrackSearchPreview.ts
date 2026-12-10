import { useCallback, useEffect, useRef, useState } from 'react';
import { type WebTrackItem, fetchTrackPage } from '../api/client.js';
import { useDebouncedSearch } from './useDebouncedSearch.js';

interface SearchPreview {
  query: string;
  items: WebTrackItem[];
  total: number;
  failed?: boolean;
}

export function useTrackSearchPreview(query: string, limit: number) {
  const [preview, setPreview] = useState<SearchPreview | null>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const settledQuery = useDebouncedSearch(query);

  const load = useCallback(
    (term: string) => {
      activeRequest.current?.abort();
      const request = new AbortController();
      activeRequest.current = request;
      void fetchTrackPage(term, 1, limit, request.signal)
        .then((page) => {
          if (!request.signal.aborted) {
            setPreview({ query: term, items: page.items, total: page.total });
          }
        })
        .catch(() => {
          if (!request.signal.aborted) {
            setPreview({ query: term, items: [], total: 0, failed: true });
          }
        });
    },
    [limit],
  );

  useEffect(() => {
    if (settledQuery) load(settledQuery);
    return () => activeRequest.current?.abort();
  }, [load, settledQuery]);

  return {
    preview: query && preview?.query === query ? preview : null,
    retry: () => {
      setPreview(null);
      load(query);
    },
  };
}
