import { useEffect, useState } from 'react';

export function useDebouncedSearch(query: string) {
  const [settledQuery, setSettledQuery] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setSettledQuery(query), query ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [query]);

  return query ? settledQuery : '';
}
