import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { must, useData } from '../lib/useData';
import { addDays, dayName, hhmm, monthGrid, monthLabel, parseISODate, shortDate, startOfWeek, todayISO, weekDays } from '../lib/dates';
import type { DoctorVisit, Task, Visit } from '../lib/types';
import { useCircle } from '../state/circle';
import { Avatar, ErrorBox, Segmented, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { DONE_LABEL, DoneSheet, useVisitLabel, VisitSheet, visitTime } from '../components/VisitSheets';
import { TaskRow, TaskSheet } from './Tasks';

type View = 'week' | 'month';
interface Agenda { visits: Visit[]; doctors: DoctorVisit[]; tasks: Task[] }

const VIEW_KEY = 'maagal.calview';

export default function CalendarPage() {
  const today = todayISO();
  const [view, setViewState] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === 'month' ? 'month' : 'week'));
  const [anchor, setAnchor] = useState(today);          // יום כלשהו בשבוע/בחודש המוצג
  const [selected, setSelected] = useState(today);      // היום שנבחר בתצוגת חודש
  const [sheet, setSheet] = useState<{ visit?: Visit; date?: string } | null>(null);
  const [doneFor, setDoneFor] = useState<Visit | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  const { circle } = useCircle();

  const setView = (v: View) => { setViewState(v); localStorage.setItem(VIEW_KEY, v); };
  const days = view === 'week' ? weekDays(startOfWeek(anchor)) : monthGrid(anchor);
  const from = days[0];
  const to = days[days.length - 1];

  const { data, loading, error } = useData(async (): Promise<Agenda> => {
    const cid = circle!.id;
    const [v, d, t] = await Promise.all([
      supabase.from('visits').select('*').eq('circle_id', cid).gte('visit_date', from).lte('visit_date', to).order('start_time'),
      supabase.from('doctor_visits').select('*').eq('circle_id', cid).gte('visit_date', from).lte('visit_date', to).order('visit_time'),
      supabase.from('tasks').select('*').eq('circle_id', cid).gte('due_date', from).lte('due_date', to).order('created_at'),
    ]);
    return { visits: must(v) as Visit[], doctors: must(d) as DoctorVisit[], tasks: must(t) as Task[] };
  }, [circle?.id, from, to]);

  const onDay = (d: string): Agenda => ({
    visits: (data?.visits ?? []).filter((v) => v.visit_date === d),
    doctors: (data?.doctors ?? []).filter((v) => v.visit_date === d),
    tasks: (data?.tasks ?? []).filter((t) => t.due_date === d),
  });

  function move(dir: 1 | -1) {
    if (view === 'week') return setAnchor(addDays(anchor, dir * 7));
    const a = parseISODate(anchor);
    const next = new Date(a.getFullYear(), a.getMonth() + dir, 1);
    const iso = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`;
    setAnchor(iso);
    setSelected(iso.slice(0, 7) === today.slice(0, 7) ? today : iso);
  }

  const weekStart = startOfWeek(anchor);
  const isCurrent = view === 'week' ? weekStart === startOfWeek(today) : anchor.slice(0, 7) === today.slice(0, 7);
  const label = view === 'month' ? monthLabel(anchor)
    : isCurrent ? 'השבוע' : weekStart === startOfWeek(addDays(today, 7)) ? 'שבוע הבא'
    : weekStart === startOfWeek(addDays(today, -7)) ? 'שבוע שעבר' : `${shortDate(days[0])}–${shortDate(days[6])}`;

  const dayProps = { onVisit: (v: Visit) => setSheet({ visit: v }), onDone: setDoneFor, onTask: setTask, onAdd: (d: string) => setSheet({ date: d }) };

  return (
    <div className="stack">
      <h1>יומן</h1>
      <Segmented label="תצוגה" value={view} onChange={setView}
        options={[{ value: 'week', label: 'שבוע' }, { value: 'month', label: 'חודש' }]} />
      <div className="card tight week-nav">
        <button className="icon-btn" onClick={() => move(-1)} aria-label={view === 'week' ? 'שבוע קודם' : 'חודש קודם'}><Icon name="chevronR" /></button>
        <div className="label">
          {label}
          {view === 'week' && <div className="muted small">{shortDate(days[0])} – {shortDate(days[6])}</div>}
        </div>
        <button className="icon-btn" onClick={() => move(1)} aria-label={view === 'week' ? 'שבוע הבא' : 'חודש הבא'}><Icon name="chevronL" /></button>
      </div>
      {!isCurrent && (
        <button className="btn ghost small" onClick={() => { setAnchor(today); setSelected(today); }}>
          {view === 'week' ? 'חזרה להשבוע' : 'חזרה לחודש הזה'}
        </button>
      )}
      <ErrorBox>{error}</ErrorBox>
      {loading && !data ? <Spinner /> : view === 'week' ? (
        days.map((d) => <DayCard key={d} date={d} agenda={onDay(d)} {...dayProps} />)
      ) : (
        <>
          <MonthGrid days={days} anchor={anchor} selected={selected} onSelect={setSelected} agendaOf={onDay} />
          <DayCard date={selected} agenda={onDay(selected)} {...dayProps} />
        </>
      )}
      {sheet && <VisitSheet {...sheet} onClose={() => setSheet(null)} />}
      {doneFor && <DoneSheet visit={doneFor} onClose={() => setDoneFor(null)} />}
      {task && <TaskSheet task={task} onClose={() => setTask(null)} />}
    </div>
  );
}

const LETTERS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];

function MonthGrid({ days, anchor, selected, onSelect, agendaOf }: {
  days: string[]; anchor: string; selected: string; onSelect: (d: string) => void; agendaOf: (d: string) => Agenda;
}) {
  const { member } = useCircle();
  const today = todayISO();
  const month = anchor.slice(0, 7);
  return (
    <div className="card tight">
      <div className="month-grid" aria-label={monthLabel(anchor)}>
        {LETTERS.map((l) => <div key={l} className="month-dow" aria-hidden>{l}</div>)}
        {days.map((d) => {
          const a = agendaOf(d);
          const openTasks = a.tasks.filter((t) => !t.done_at).length;
          const count = a.visits.length + a.doctors.length + openTasks;
          const cls = ['month-day', d.slice(0, 7) !== month && 'other', d === today && 'today', d === selected && 'selected'].filter(Boolean).join(' ');
          return (
            <button key={d} className={cls} onClick={() => onSelect(d)} aria-pressed={d === selected}
              aria-label={`${dayName(d)} ${shortDate(d)}${count ? `, ${count} פריטים` : ''}`}>
              <span className="num">{parseISODate(d).getDate()}</span>
              <span className="marks" aria-hidden>
                {a.visits.slice(0, 3).map((v) => <i key={v.id} className="m-visit" style={{ ['--c' as string]: member(v.user_id)?.color }} />)}
                {a.doctors.length > 0 && <i className="m-doctor" />}
                {openTasks > 0 && <i className="m-task" />}
              </span>
            </button>
          );
        })}
      </div>
      <div className="month-legend small muted" aria-hidden>
        <span><i className="m-visit" style={{ ['--c' as string]: 'var(--m1)' }} /> ביקור (בצבע של מי שמגיע)</span>
        <span><i className="m-doctor" /> תור לרופא</span>
        <span><i className="m-task" /> משימה</span>
      </div>
    </div>
  );
}

function DayCard({ date, agenda, onVisit, onDone, onTask, onAdd }: {
  date: string; agenda: Agenda; onVisit: (v: Visit) => void; onDone: (v: Visit) => void; onTask: (t: Task) => void; onAdd: (d: string) => void;
}) {
  const { member, me, forWhom } = useCircle();
  const label = useVisitLabel();
  const today = todayISO();
  const { visits, doctors, tasks } = agenda;
  return (
    <section className={`card tight day-card ${date === today ? 'today' : ''}`} aria-label={`יום ${dayName(date)}`}>
      <div className="day-head">
        <strong>יום {dayName(date)}</strong>
        <span className="muted small">{shortDate(date)}</span>
        {date === today && <span className="tag done">היום</span>}
      </div>
      <div className="list">
        {visits.map((v) => {
          const m = member(v.user_id);
          const mine = v.user_id === me?.user_id;
          return (
            <div key={v.id} className="row">
              <button className="visit-row" onClick={() => onVisit(v)}>
                <Avatar member={m} />
                <div className="spacer">
                  <strong>{m?.name}</strong>
                  <div className="muted small">{label(v)} {visitTime(v) && `· ${visitTime(v)}`}</div>
                  {v.note && <div className="small" style={{ marginTop: 2 }}>{v.note}</div>}
                </div>
                {v.status === 'done' && <span className="tag done"><Icon name="check" /> התקיים</span>}
              </button>
              {mine && v.status === 'planned' && v.visit_date <= today && (
                <button className="btn small" onClick={() => onDone(v)}>{DONE_LABEL[v.kind]}</button>
              )}
            </div>
          );
        })}
        {doctors.map((d) => (
          <Link key={d.id} to={`/health/doctor/${d.id}`} className="list-item">
            <span className="feed-icon"><Icon name="doctor" /></span>
            <div className="grow">
              <strong>{date >= today ? 'תור' : 'ביקור'} אצל {d.doctor_name}</strong>
              <div className="small muted">{[forWhom(d.person_id), hhmm(d.visit_time), d.specialty].filter(Boolean).join(' · ') || 'רופא'}</div>
            </div>
            <Icon name="chevronL" size={22} />
          </Link>
        ))}
        {tasks.map((t) => <TaskRow key={t.id} t={t} onOpen={() => onTask(t)} />)}
      </div>
      <button className="add-slot" onClick={() => onAdd(date)}>
        <Icon name="plus" size={20} /> {date >= today ? `להירשם ${visits.length ? 'גם ' : ''}ליום הזה` : 'להוסיף ביקור שהיה'}
      </button>
    </section>
  );
}
