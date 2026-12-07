import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { friendlyError, supabase } from '../lib/supabase';
import { must, notifyChanged, useData } from '../lib/useData';
import { daysBetween, fullDate, timeAgo, toISODate, todayISO } from '../lib/dates';
import type { Medication, MedHistory } from '../lib/types';
import { useCircle } from '../state/circle';
import { ErrorBox, Spinner, toast } from '../components/ui';
import { Icon } from '../components/Icon';
import { MedSheet, StopSheet } from '../components/MedSheet';

const ACTION = { created: 'נוספה לרשימה', updated: 'שינוי', stopped: 'הופסקה', resumed: 'חודשה' } as const;
const FIELD_LABEL: Record<string, string> = { name: 'שם', dosage: 'מינון', times: 'שעות', instructions: 'הוראות' };

const show = (v: unknown) => (Array.isArray(v) ? v.join(', ') || '—' : String(v ?? '') || '—');

export default function MedicationPage() {
  const { id = '' } = useParams();
  const { nameOf, isAdmin } = useCircle();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const [stop, setStop] = useState(false);
  const { data, loading, error } = useData(async () => {
    const [med, hist] = await Promise.all([
      supabase.from('medications').select('*').eq('id', id).single(),
      supabase.from('medication_history').select('*').eq('medication_id', id).order('changed_at', { ascending: false }),
    ]);
    return { med: must(med) as Medication, hist: must(hist) as MedHistory[] };
  }, [id]);

  async function remove() {
    if (!confirm('למחוק את התרופה וכל ההיסטוריה שלה? בדרך כלל עדיף לסמן "הפסקה".')) return;
    const { error } = await supabase.from('medications').delete().eq('id', id);
    if (error) return toast(friendlyError(error));
    notifyChanged();
    nav('/health', { replace: true });
  }

  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorBox>{error ?? 'לא נמצא'}</ErrorBox>;
  const { med, hist } = data;

  return (
    <div className="stack">
      <Link to="/health" className="btn ghost small" style={{ alignSelf: 'flex-start' }}><Icon name="chevronR" size={20} /> לכל התרופות</Link>
      <div className="card stack">
        <div className="row">
          <h1 className="spacer">{med.name}</h1>
          {!med.active && <span className="tag attention">הופסקה</span>}
        </div>
        <dl className="stack" style={{ margin: 0 }}>
          <div><dt className="muted small">מינון</dt><dd style={{ margin: 0, fontWeight: 700 }}>{med.dosage || '—'}</dd></div>
          <div><dt className="muted small">שעות</dt><dd style={{ margin: 0 }} className="med-times">
            {med.times.length ? med.times.map((t) => <span key={t} className="tag" dir="ltr">{t}</span>) : '—'}</dd></div>
          {med.instructions && <div><dt className="muted small">הוראות</dt><dd style={{ margin: 0 }}>{med.instructions}</dd></div>}
        </dl>
        <div className="two-cols">
          <button className="btn" onClick={() => setEdit(true)}><Icon name="edit" /> שינוי</button>
          <button className="btn secondary" onClick={() => setStop(true)}>{med.active ? 'הפסקה' : 'חידוש'}</button>
        </div>
      </div>

      <section className="card">
        <div className="card-head"><Icon name="history" /><h2>היסטוריית שינויים</h2></div>
        <div className="timeline">
          {hist.map((h) => {
            const changed = h.old_data && h.new_data
              ? Object.keys(FIELD_LABEL).filter((k) => JSON.stringify(h.old_data![k]) !== JSON.stringify(h.new_data![k]))
              : [];
            return (
              <div key={h.id} className="tl-item">
                <div><b>{ACTION[h.action]}</b> · {nameOf(h.changed_by) || 'מערכת'}</div>
                <div className="small muted">{fullDate(toISODate(new Date(h.changed_at)))}
                  {daysBetween(toISODate(new Date(h.changed_at)), todayISO()) < 7 && ` · ${timeAgo(h.changed_at)}`}</div>
                {changed.map((k) => (
                  <div key={k} className="diff">
                    {FIELD_LABEL[k]}: <del>{show(h.old_data![k])}</del> ← <ins>{show(h.new_data![k])}</ins>
                  </div>
                ))}
                {h.reason && <div className="feed-item" style={{ padding: 0 }}><div className="note" style={{ marginTop: 6, padding: '8px 12px', background: 'var(--surface-2)', borderRadius: 12 }}>סיבה: {h.reason}</div></div>}
              </div>
            );
          })}
        </div>
      </section>
      {isAdmin && <button className="btn danger block" onClick={remove}><Icon name="trash" /> מחיקה (מנהל בלבד)</button>}
      {edit && <MedSheet med={med} onClose={() => setEdit(false)} />}
      {stop && <StopSheet med={med} onClose={() => setStop(false)} />}
    </div>
  );
}
