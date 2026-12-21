import { useCallback, useEffect, useState } from 'react';

import { ApiFailure, asFailure } from '../api/call';

/** Загрузка данных с повтором: load должен быть обёрнут в useCallback. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<ApiFailure>();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(undefined);
    load().then(
      (result) => !cancelled && setData(result),
      (reason) => !cancelled && setError(asFailure(reason)),
    );
    return () => {
      cancelled = true;
    };
  }, [load, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  return { data, error, reload };
}
