import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { must, useData } from '../lib/useData';
import { addDays, dayName, friendlyDate, hhmm, parseISODate, shortDate, shortMonth, timeAgo, todayISO } from '../lib/dates';
import { formatMoney, toCents } from '../lib/money';
import { fetchLoad, LOAD_DAYS } from '../lib/loadData';
import type { Activity, DoctorVisit, Task, Visit } from '../lib/types';
import { useCircle } from '../state/circle';
import { Avatar, ErrorBox, Spinner, toast } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import { DONE_LABEL, DoneSheet, useVisitLabel, VisitSheet, visitTime } from '../components/VisitSheets';
import { TaskRow, TaskSheet } from './Tasks';
import { SharesBar } from './Load';
import { enablePush, pushSupported } from '../lib/push';
import { DoctorSheet } from '../components/DoctorSheet';

export default function HomePage() {
  const { circle, members, myName } = useCircle();
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const ids = members.map((m) => m.user_id);

  const { data, loading, error } = useData(async () => {
    const cid = circle!.id;
    const [v, d, t, a] = await Promise.all([
      supabase.from('visits').select('*').eq('circle_id', cid).in('visit_date', [today, tomorrow]).order('start_time'),
      supabase.from('doctor_visits').select('*').eq('circle_id', cid).in('visit_date', [today, tomorrow]),
      supabase.from('tasks').select('*').eq('circle_id', cid).is('done_at', null).lte('due_date', tomorrow).order('due_date'),
      supabase.from('activity').select('*').eq('circle_id', cid).order('created_at', { ascending: false }).limit(25),
    ]);
    return { visits: must(v) as Visit[], doctors: must(d) as DoctorVisit[], tasks: must(t) as Task[], activity: must(a) as Activity[] };
  }, [circle?.id, today]);
  const load = useData(() => fetchLoad(circle!.id, ids), [circle?.id, ids.join()]);

  const hour = new Date().getHours();
  const greeting = hour < 5 ? 'לילה טוב' : hour < 12 ? 'בוקר טוב' : hour < 17 ? 'צהריים טובים' : hour < 21 ? 'ערב טוב' : 'לילה טוב';

  return (
    <div className="stack-lg">
      <h1>{greeting}{myName && `, ${myName}`}</h1>
      <PushPrompt />
      <ErrorBox>{error}</ErrorBox>
      {loading && !data ? <Spinner /> : data && (
        <>
          <DayCard title="היום" date={today} data={data} />
          <DayCard title="מחר" date={tomorrow} data={data} />
          <UpcomingCard />
          {load.data && (
            <Link to="/load" className="card" style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}>
              <div className="card-head"><Icon name="chart" /><h2>{LOAD_DAYS} הימים האחרונים</h2><Icon name="chevronL" size={22} /></div>
              <p>ביחד: <b>{load.data.totals.visits}</b> ביקורים · <b>{load.data.totals.tasks}</b> משימות · <b>{formatMoney(load.data.totals.spent)}</b></p>
              <SharesBar rows={load.data.rows} members={members} metric="visits" compact />
              <div className="row wrap small" style={{ gap: 12 }}>
                {members.map((m) => (
                  <span key={m.user_id} className="row" style={{ gap: 6 }}>
                    <span className="dot" style={{ ['--c' as string]: m.color }} />{m.name} {load.data!.rows.find((r) => r.userId === m.user_id)?.visits ?? 0}
                  </span>
                ))}
              </div>
            </Link>
          )}
          <section className="card tight">
            <h2 style={{ padding: '4px 0' }}>עדכונים אחרונים</h2>
            {data.activity.length === 0 ? <p className="muted">עוד אין עדכונים. ברגע שמישהו יירשם לביקור או יוסיף משהו – זה יופיע כאן.</p> : (
              <div className="list">{data.activity.map((a) => <FeedItem key={a.id} a={a} />)}</div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function DayCard({ title, date, data }: {
  title: string; date: string;
  data: { visits: Visit[]; doctors: DoctorVisit[]; tasks: Task[] };
}) {
  const { member, me } = useCircle();
  const today = todayISO();
  const [visitSheet, setVisitSheet] = useState<{ visit?: Visit; date?: string } | null>(null);
  const [doneFor, setDoneFor] = useState<Visit | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  const label = useVisitLabel();
  const { forWhom } = useCircle();
  const visits = data.visits.filter((v) => v.visit_date === date);
  const doctors = data.doctors.filter((d) => d.visit_date === date);
  const tasks = data.tasks.filter((t) => (date === today ? t.due_date! <= today : t.due_date === date));
  const empty = !visits.length && !doctors.length && !tasks.length;

  return (
    <section className="card tight" aria-label={title}>
      <div className="card-head" style={{ marginBottom: 2 }}>
        <h2>{title}</h2>
        <span className="muted small">יום {dayName(date)} {shortDate(date)}</span>
      </div>
      <div className="list">
        {visits.map((v) => (
          <div key={v.id} className="row">
            <button className="visit-row" onClick={() => setVisitSheet({ visit: v })}>
              <Avatar member={member(v.user_id)} />
              <div className="spacer">
                <strong>{label(v)} · {member(v.user_id)?.name}</strong>
                <div className="small muted">{visitTime(v) || 'בלי שעה מוגדרת'}</div>
              </div>
              {v.status === 'done' && <span className="tag done"><Icon name="check" /> התקיים</span>}
            </button>
            {v.user_id === me?.user_id && v.status === 'planned' && date === today && (
              <button className="btn small" onClick={() => setDoneFor(v)}>{DONE_LABEL[v.kind]}</button>
            )}
          </div>
        ))}
        {doctors.map((d) => (
          <Link key={d.id} to={`/health/doctor/${d.id}`} className="list-item">
            <span className="feed-icon"><Icon name="doctor" /></span>
            <div className="grow"><strong>{date === today ? 'ביקור' : 'תור'} אצל {d.doctor_name}</strong><div className="small muted">{[forWhom(d.person_id), hhmm(d.visit_time), d.specialty].filter(Boolean).join(' · ')}</div></div>
          </Link>
        ))}
        {tasks.map((t) => <TaskRow key={t.id} t={t} onOpen={() => setTask(t)} />)}
      </div>
      {!visits.length && (
        <button className="add-slot" onClick={() => setVisitSheet({ date })}>
          <Icon name="plus" size={20} /> {empty ? `אין עדיין ביקור ${title === 'היום' ? 'היום' : 'מחר'} – להירשם` : 'להירשם לביקור'}
        </button>
      )}
      {visitSheet && <VisitSheet {...visitSheet} onClose={() => setVisitSheet(null)} />}
      {doneFor && <DoneSheet visit={doneFor} onClose={() => setDoneFor(null)} />}
      {task && <TaskSheet task={task} onClose={() => setTask(null)} />}
    </section>
  );
}

function FeedItem({ a }: { a: Activity }) {
  const { nameOf, member, circle } = useCircle();
  const parentName = circle?.parent_name ?? '';
  const d = a.data as Record<string, string>;
  let icon: IconName = 'heart';
  let text = '';
  let note: string | null = null;
  let to: string | null = null;
  const when = d.date ? friendlyDate(d.date) : '';
  switch (a.kind) {
    case 'visit_planned':
      icon = 'calendar'; to = '/visits';
      text = d.kind === 'take' ? `חדש ביומן – לקחת את ${d.person || parentName}: ${nameOf(d.user_id)}, ${when}`
        : `${d.kind === 'shift' ? 'תורנות חדשה' : 'ביקור חדש'} ביומן${d.person ? ` (${d.person})` : ''}: ${nameOf(d.user_id)}, ${when}`;
      break;
    case 'visit_done':
      icon = 'check'; to = '/visits';
      text = d.kind === 'take' ? `בוצע – לקחת את ${d.person || parentName}: ${nameOf(d.user_id)}, ${when}`
        : `${d.kind === 'shift' ? 'תורנות הסתיימה' : 'ביקור התקיים'}${d.person ? ` (${d.person})` : ''}: ${nameOf(d.user_id)}, ${when}`;
      note = d.note || null;
      break;
    case 'med_created': icon = 'pill'; to = `/health/med/${d.id}`; text = `תרופה חדשה ברשימה: ${d.name}`; note = d.reason || null; break;
    case 'med_updated': icon = 'pill'; to = `/health/med/${d.id}`; text = `שינוי בתרופה: ${d.name}`; note = d.reason || null; break;
    case 'med_stopped': icon = 'pill'; to = `/health/med/${d.id}`; text = `תרופה הופסקה: ${d.name}`; note = d.reason || null; break;
    case 'med_resumed': icon = 'pill'; to = `/health/med/${d.id}`; text = `תרופה חודשה: ${d.name}`; note = d.reason || null; break;
    case 'doctor_visit':
      icon = 'doctor'; to = `/health/doctor/${d.id}`;
      text = d.date > todayISO() ? `תור אצל ${d.doctor}: ${when}` : `ביקור אצל ${d.doctor}`;
      break;
    case 'expense': icon = 'wallet'; to = '/expenses'; text = `הוצאה: ${d.description} · ${formatMoney(toCents(d.amount))}`; break;
    case 'settlement': icon = 'swap'; to = '/expenses'; text = `החזר מ${nameOf(d.from)} ל${nameOf(d.to)} · ${formatMoney(toCents(d.amount))}`; break;
    case 'task_created': icon = 'tasks'; to = '/tasks'; text = `משימה חדשה: ${d.title}${d.assignee ? ` (${nameOf(d.assignee)})` : ''}`; break;
    case 'task_done': icon = 'check'; to = '/tasks'; text = `משימה בוצעה: ${d.title}`; break;
    case 'member_joined': icon = 'users'; text = `הצטרפות למעגל: ${nameOf(d.user_id)}`; break;
    default: text = 'עדכון';
  }
  const body = (
    <>
      <span className="feed-icon"><Icon name={icon} /></span>
      <div className="grow">
        <div>{text}</div>
        {note && <div className="note">{note}</div>}
        <div className="small muted row" style={{ gap: 6, marginTop: 4 }}>
          {a.actor && <Avatar member={member(a.actor)} size="sm" />}
          {a.actor && nameOf(a.actor)} · {timeAgo(a.created_at)}
        </div>
      </div>
    </>
  );
  return to
    ? <Link to={to} className="feed-item" style={{ color: 'inherit', textDecoration: 'none' }}>{body}</Link>
    : <div className="feed-item">{body}</div>;
}

const PROMPT_KEY = 'maagal.pushPrompt';

/** הצעה חד־פעמית להפעיל תזכורות בטלפון */
function PushPrompt() {
  const [hidden, setHidden] = useState(() =>
    !pushSupported() || Notification.permission !== 'default' || localStorage.getItem(PROMPT_KEY) === 'done');
  if (hidden) return null;
  const close = () => { localStorage.setItem(PROMPT_KEY, 'done'); setHidden(true); };
  async function enable() {
    try { await enablePush(); toast('התזכורות הופעלו'); } catch { /* אפשר להפעיל אחר כך בהגדרות */ }
    close();
  }
  return (
    <section className="card stack push-prompt">
      <div className="row">
        <span className="feed-icon"><Icon name="bell" /></span>
        <div className="grow">
          <strong>רוצה תזכורות בטלפון?</strong>
          <p className="small muted">ב־8:00 מה יש היום, וב־20:00 מה מחכה מחר.</p>
        </div>
      </div>
      <div className="two-cols">
        <button className="btn small" onClick={enable}>כן, להפעיל</button>
        <button className="btn ghost small" onClick={close}>לא עכשיו</button>
      </div>
    </section>
  );
}

/** התורים הבאים לרופאים – לפי תאריך */
function UpcomingCard() {
  const { circle, people, forWhom, doctorPeopleEnabled } = useCircle();
  const today = todayISO();
  const [adding, setAdding] = useState(false);
  const [who, setWho] = useState<string>('all');  // 'all' | 'parent' | person id
  const { data } = useData(async () => must(
    await supabase.from('doctor_visits').select('*').eq('circle_id', circle!.id).gte('visit_date', today)
      .order('visit_date').order('visit_time', { nullsFirst: false }).limit(30),
  ) as DoctorVisit[], [circle?.id, today]);

  const shown = (data ?? []).filter((d) => who === 'all' || (who === 'parent' ? !d.person_id : d.person_id === who)).slice(0, 6);

  return (
    <section className="card tight" aria-label="התורים הבאים">
      <div className="card-head" style={{ marginBottom: 2 }}>
        <Icon name="doctor" /><h2>התורים הבאים</h2>
        <Link to="/health?tab=doctors" className="small" style={{ fontWeight: 600 }}>הכול</Link>
      </div>
      {doctorPeopleEnabled && people.length > 0 && (
        <div className="chips" role="group" aria-label="סינון לפי אדם" style={{ margin: '6px 0' }}>
          {[['all', 'הכול'], ['parent', circle?.parent_name ?? ''], ...people.map((p) => [p.id, p.name])].map(([v, l]) => (
            <button key={v} type="button" className="chip" aria-pressed={who === v} onClick={() => setWho(v)}>{l}</button>
          ))}
        </div>
      )}
      {shown.length === 0 && data && <p className="muted small" style={{ padding: '6px 0' }}>אין תורים קרובים.</p>}
      <div className="list">
        {shown.map((d) => (
          <Link key={d.id} to={`/health/doctor/${d.id}`} className="list-item">
            <span className="date-badge" aria-hidden>
              <b>{parseISODate(d.visit_date).getDate()}</b>
              <small>{shortMonth(d.visit_date)}</small>
            </span>
            <div className="grow">
              <strong>{d.doctor_name}</strong>{d.specialty && <span className="muted"> · {d.specialty}</span>}
              <div className="small muted">{[forWhom(d.person_id), friendlyDate(d.visit_date), hhmm(d.visit_time)].filter(Boolean).join(' · ')}</div>
            </div>
            <Icon name="chevronL" size={22} />
          </Link>
        ))}
      </div>
      <button className="add-slot" onClick={() => setAdding(true)}><Icon name="plus" size={20} /> תור חדש</button>
      {adding && <DoctorSheet onClose={() => setAdding(false)} />}
    </section>
  );
}
