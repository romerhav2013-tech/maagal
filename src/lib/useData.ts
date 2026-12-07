import { useCallback, useEffect, useRef, useState } from 'react';
import { friendlyError } from './supabase';

const EVENT = 'maagal:changed';

/** לקרוא אחרי כל שינוי, כדי שכל המסכים יטענו מחדש */
export const notifyChanged = () => window.dispatchEvent(new Event(EVENT));

/** טעינת נתונים פשוטה: נטען מחדש אחרי שינויים וכשחוזרים לאפליקציה */
export function useData<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const reload = useCallback(async () => {
    try {
      const d = await loaderRef.current();
      setData(d);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && reload();
    window.addEventListener(EVENT, reload);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener(EVENT, reload);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [reload]);

  return { data, error, loading, reload };
}

/** זורק שגיאה אם לשאילתה יש שגיאה, ומחזיר את הנתונים */
export function must<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data as T;
}
