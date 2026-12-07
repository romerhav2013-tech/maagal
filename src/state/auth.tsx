import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

interface AuthState {
  session: Session | null;
  userId: string | null;
  loading: boolean;
  recovering: boolean;          // הגיע מלינק "איפוס סיסמה"
  doneRecovering: () => void;
}

const Ctx = createContext<AuthState>({ session: null, userId: null, loading: true, recovering: false, doneRecovering: () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      // החשבון נמחק (או החיבור לא תקף יותר)? יוצאים, במקום להישאר "מחוברים" למשתמש שלא קיים
      if (data.session) {
        const { error } = await supabase.auth.getUser();
        if (error && (error.status === 401 || error.status === 403 || /not.?found|does not exist|invalid/i.test(error.message))) {
          await supabase.auth.signOut({ scope: 'local' });
          localStorage.removeItem('maagal.circle');
          setSession(null);
          setLoading(false);
          return;
        }
      }
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  return (
    <Ctx.Provider value={{ session, userId: session?.user.id ?? null, loading, recovering, doneRecovering: () => setRecovering(false) }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
