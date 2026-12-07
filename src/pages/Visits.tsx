import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { must, useData } from '../lib/useData';
import { addDays, dayName, shortDate, startOfWeek, todayISO, weekDays } from '../lib/dates';
import type { Visit } from '../lib/types';
import { useCircle } from '../state/circle';
import { Avatar, ErrorBox, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { DoneSheet, KIND_LABEL, VisitSheet, visitTime } from '../components/VisitSheets';

export default function VisitsPage() {
  const { circle, member, me } = useCircle();
  const today = todayISO();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today));
  const [sheet, setSheet] = useState<{ visit?: Visit; date?: string } | null>(null);
  const [doneFor, setDoneFor] = useState<Visit | null>(null);
  const days = weekDays(weekStart);

  const { data, loading, error } = useData(async () => must(
    await supabase.from('visits').select('*').eq('circle_id', circle!.id)
      .gte('visit_date', days[0]).lte('visit_date', days[6]).order('visit_date').order('start_time'),
  ) as Visit[], [circle?.id, weekStart]);

  const isThisWeek = weekStart === startOfWeek(today);
  const label = isThisWeek ? 'השבוע' : weekStart === startOfWeek(addDays(today, 7)) ? 'שבוע הבא'
    : weekStart === startOfWeek(addDays(today, -7)) ? 'שבוע שעבר' : `${shortDate(days[0])}–${shortDate(days[6])}`;

  return (
    <div className="stack">
      <div className="row">
        <h1 className="spacer">לוח ביקורים</h1>
      </div>
      <div className="card tight week-nav">
        <button className="icon-btn" onClick={() => setWeekStart(addDays(weekStart, -7))} aria-label="שבוע קודם"><Icon name="chevronR" /></button>
        <div className="label">
          {label}
          <div className="muted small">{shortDate(days[0])} – {shortDate(days[6])}</div>
        </div>
        <button className="icon-btn" onClick={() => setWeekStart(addDays(weekStart, 7))} aria-label="שבוע הבא"><Icon name="chevronL" /></button>
      </div>
      {!isThisWeek && <button className="btn ghost small" onClick={() => setWeekStart(startOfWeek(today))}>חזרה להשבוע</button>}
      <ErrorBox>{error}</ErrorBox>
      {loading && !data ? <Spinner /> : days.map((d) => {
        const list = (data ?? []).filter((v) => v.visit_date === d);
        return (
          <section key={d} className={`card tight day-card ${d === today ? 'today' : ''}`} aria-label={`יום ${dayName(d)}`}>
            <div className="day-head">
              <strong>יום {dayName(d)}</strong>
              <span className="muted small">{shortDate(d)}</span>
              {d === today && <span className="tag done">היום</span>}
            </div>
            <div className="list">
              {list.map((v) => {
                const m = member(v.user_id);
                const mine = v.user_id === me?.user_id;
                return (
                  <div key={v.id} className="row">
                    <button className="visit-row" onClick={() => setSheet({ visit: v })}>
                      <Avatar member={m} />
                      <div className="spacer">
                        <strong>{m?.name}</strong>
                        <div className="muted small">{KIND_LABEL[v.kind]} {visitTime(v) && `· ${visitTime(v)}`}</div>
                        {v.note && <div className="small" style={{ marginTop: 2 }}>{v.note}</div>}
                      </div>
                      {v.status === 'done' && <span className="tag done"><Icon name="check" /> התקיים</span>}
                    </button>
                    {mine && v.status === 'planned' && v.visit_date <= today && (
                      <button className="btn small" onClick={() => setDoneFor(v)}>ביקרתי</button>
                    )}
                  </div>
                );
              })}
            </div>
            <button className="add-slot" onClick={() => setSheet({ date: d })}>
              <Icon name="plus" size={20} /> {d >= today ? `להירשם ${list.length ? 'גם ' : ''}ליום הזה` : 'להוסיף ביקור שהיה'}
            </button>
          </section>
        );
      })}
      {sheet && <VisitSheet {...sheet} onClose={() => setSheet(null)} />}
      {doneFor && <DoneSheet visit={doneFor} onClose={() => setDoneFor(null)} />}
    </div>
  );
}
