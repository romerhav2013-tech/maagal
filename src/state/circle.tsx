import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import type { CarePerson, Circle, Member, Profile, Role } from '../lib/types';
import { useAuth } from './auth';

// צבעים קבועים לפי סדר ההצטרפות (נבדקו להבחנה גם עם עיוורון צבעים)
export const MEMBER_COLORS = ['var(--m1)', 'var(--m2)', 'var(--m3)', 'var(--m4)', 'var(--m5)', 'var(--m6)', 'var(--m7)'];
const KEY = 'maagal.circle';

interface CircleState {
  loading: boolean;
  circles: Circle[];
  circle: Circle | null;
  members: Member[];           // חברים פעילים
  people: CarePerson[];        // אנשים נוספים במעגל (חוץ מההורה)
  peopleEnabled: boolean;      // מסד הנתונים כבר תומך באנשים נוספים ובסוג "לקחת"
  doctorPeopleEnabled: boolean; // אפשר לבחור למי תור אצל רופא
  forWhom: (personId: string | null | undefined) => string;  // שם האדם, רק כשיש במעגל יותר מאדם אחד
  personName: (id: string | null | undefined) => string;  // ריק = ההורה
  allMembers: Member[];        // כולל מי שעזב (לשמות בהיסטוריה ובחובות)
  me: Member | null;
  isAdmin: boolean;
  myName: string;
  member: (id: string | null | undefined) => Member | null;
  nameOf: (id: string | null | undefined) => string;
  selectCircle: (id: string) => void;
  reload: () => Promise<void>;
}

const Ctx = createContext<CircleState | null>(null);

export function CircleProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const [loading, setLoading] = useState(true);
  const [circles, setCircles] = useState<Circle[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(() => localStorage.getItem(KEY));
  const [allMembers, setAllMembers] = useState<Member[]>([]);
  const [myName, setMyName] = useState('');
  const [people, setPeople] = useState<CarePerson[]>([]);
  const [peopleEnabled, setPeopleEnabled] = useState(false);
  const [doctorPeopleEnabled, setDoctorPeopleEnabled] = useState(false);

  const reload = useCallback(async () => {
    if (!userId) return;
    const [{ data: cs }, { data: me }] = await Promise.all([
      supabase.from('circles').select('*').order('created_at'),
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    ]);
    setMyName((me as Profile | null)?.display_name ?? '');
    const list = (cs ?? []) as Circle[];
    setCircles(list);
    const chosen = list.find((c) => c.id === currentId) ?? list[0] ?? null;
    if (chosen && chosen.id !== currentId) {
      setCurrentId(chosen.id);
      localStorage.setItem(KEY, chosen.id);
    }
    if (chosen) {
      const [{ data: ms }, { data: pp, error: pe }, { error: de }] = await Promise.all([
        supabase.from('circle_members').select('*').eq('circle_id', chosen.id).order('joined_at'),
        supabase.from('care_people').select('*').eq('circle_id', chosen.id).order('created_at'),
        supabase.from('doctor_visits').select('person_id').limit(0),
      ]);
      setPeople((pp ?? []) as CarePerson[]);
      setPeopleEnabled(!pe);
      setDoctorPeopleEnabled(!pe && !de);
      const ids = (ms ?? []).map((m) => m.user_id);
      const { data: ps } = await supabase.from('profiles').select('*').in('id', ids);
      const names = new Map((ps ?? []).map((p: Profile) => [p.id, p.display_name]));
      setAllMembers((ms ?? []).map((m, i) => {
        const name = names.get(m.user_id) ?? 'לא ידוע';
        return {
          ...m, role: m.role as Role, name,
          initial: name.trim().charAt(0) || '?',
          color: MEMBER_COLORS[Math.min(i, MEMBER_COLORS.length - 1)],
        };
      }));
    } else {
      setAllMembers([]);
      setPeople([]);
    }
    setLoading(false);
  }, [userId, currentId]);

  useEffect(() => { reload(); }, [reload]);

  const value = useMemo<CircleState>(() => {
    const members = allMembers.filter((m) => !m.left_at);
    const byId = new Map(allMembers.map((m) => [m.user_id, m]));
    const me = members.find((m) => m.user_id === userId) ?? null;
    const circle = circles.find((c) => c.id === currentId) ?? null;
    const peopleById = new Map(people.map((p) => [p.id, p.name]));
    return {
      loading, circles, allMembers, members, me, myName, people, peopleEnabled, doctorPeopleEnabled, circle,
      forWhom: (id) => (people.length ? (id ? peopleById.get(id) ?? 'לא ידוע' : circle?.parent_name ?? '') : ''),
      personName: (id) => (id ? peopleById.get(id) ?? 'לא ידוע' : circle?.parent_name ?? ''),
      isAdmin: me?.role === 'admin',
      member: (id) => (id ? byId.get(id) ?? null : null),
      nameOf: (id) => (id ? byId.get(id)?.name ?? 'לא ידוע' : ''),
      selectCircle: (id) => { localStorage.setItem(KEY, id); setLoading(true); setCurrentId(id); },
      reload,
    };
  }, [loading, circles, allMembers, people, peopleEnabled, doctorPeopleEnabled, userId, currentId, myName, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCircle() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCircle outside provider');
  return c;
}
