import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { must, useData } from '../lib/useData';
import { friendlyDate, fullDate, hhmm, todayISO } from '../lib/dates';
import type { DoctorVisit, Medication } from '../lib/types';
import { useCircle } from '../state/circle';
import { Empty, ErrorBox, Fab, Segmented, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { MedSheet } from '../components/MedSheet';
import { DoctorSheet } from '../components/DoctorSheet';

export default function HealthPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'doctors' ? 'doctors' : 'meds';
  return (
    <div className="stack">
      <h1>בריאות</h1>
      <Segmented label="מדור" value={tab} onChange={(v) => setParams(v === 'meds' ? {} : { tab: v }, { replace: true })}
        options={[{ value: 'meds', label: 'תרופות' }, { value: 'doctors', label: 'ביקורים אצל רופאים' }]} />
      {tab === 'meds' ? <Meds /> : <Doctors />}
    </div>
  );
}

function Meds() {
  const { circle } = useCircle();
  const [adding, setAdding] = useState(false);
  const { data, loading, error } = useData(async () => must(
    await supabase.from('medications').select('*').eq('circle_id', circle!.id).order('name'),
  ) as Medication[], [circle?.id]);
  const active = (data ?? []).filter((m) => m.active);
  const stopped = (data ?? []).filter((m) => !m.active);

  return (
    <>
      <ErrorBox>{error}</ErrorBox>
      {loading && !data ? <Spinner /> : (
        <>
          {active.length === 0 && <div className="card"><Empty icon="pill">עוד לא הוספתם תרופות. אפשר להתחיל מהרשימה של קופת החולים.</Empty></div>}
          {active.map((m) => <MedCard key={m.id} m={m} />)}
          {stopped.length > 0 && (
            <details className="card tight">
              <summary style={{ cursor: 'pointer', fontWeight: 700, minHeight: 40, display: 'flex', alignItems: 'center' }}>
                תרופות שהופסקו ({stopped.length})
              </summary>
              <div className="list">
                {stopped.map((m) => (
                  <Link key={m.id} to={`/health/med/${m.id}`} className="list-item">
                    <div className="grow"><strong>{m.name}</strong><div className="small muted">{m.dosage}</div></div>
                    <Icon name="chevronL" size={22} />
                  </Link>
                ))}
              </div>
            </details>
          )}
          <p className="muted small center">כל שינוי בתרופה נשמר בהיסטוריה: מי שינה, מתי ולמה.</p>
        </>
      )}
      <Fab label="תרופה" onClick={() => setAdding(true)} />
      {adding && <MedSheet onClose={() => setAdding(false)} />}
    </>
  );
}

function MedCard({ m }: { m: Medication }) {
  return (
    <Link to={`/health/med/${m.id}`} className="card tight" style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}>
      <div className="row">
        <div className="feed-icon"><Icon name="pill" /></div>
        <div className="spacer">
          <strong style={{ fontSize: '1.1rem' }}>{m.name}</strong>
          {m.dosage && <span className="muted"> · {m.dosage}</span>}
          {m.instructions && <div className="small muted">{m.instructions}</div>}
        </div>
        <Icon name="chevronL" size={22} />
      </div>
      {m.times.length > 0 && (
        <div className="med-times">{m.times.map((t) => <span key={t} className="tag" dir="ltr"><Icon name="clock" /> {t}</span>)}</div>
      )}
    </Link>
  );
}

function Doctors() {
  const { circle, forWhom } = useCircle();
  const [adding, setAdding] = useState(false);
  const today = todayISO();
  const { data, loading, error } = useData(async () => must(
    await supabase.from('doctor_visits').select('*').eq('circle_id', circle!.id).order('visit_date', { ascending: false }).limit(200),
  ) as DoctorVisit[], [circle?.id]);
  const upcoming = (data ?? []).filter((d) => d.visit_date >= today).reverse();
  const past = (data ?? []).filter((d) => d.visit_date < today);

  const row = (d: DoctorVisit) => (
    <Link key={d.id} to={`/health/doctor/${d.id}`} className="list-item">
      <div className="feed-icon"><Icon name="doctor" /></div>
      <div className="grow">
        <strong>{d.doctor_name}</strong>{d.specialty && <span className="muted"> · {d.specialty}</span>}
        <div className="small muted">{forWhom(d.person_id) && `${forWhom(d.person_id)} · `}{d.visit_date >= today ? friendlyDate(d.visit_date) : fullDate(d.visit_date)}{d.visit_time && ` · ${hhmm(d.visit_time)}`}
          {d.attachments.length > 0 && ` · ${d.attachments.length} תמונות`}</div>
        {d.follow_up && d.visit_date < today && <div className="small" style={{ marginTop: 2 }}>המשך: {d.follow_up.slice(0, 80)}{d.follow_up.length > 80 ? '…' : ''}</div>}
      </div>
      <Icon name="chevronL" size={22} />
    </Link>
  );

  return (
    <>
      <ErrorBox>{error}</ErrorBox>
      {loading && !data ? <Spinner /> : (
        <>
          {upcoming.length > 0 && (
            <section className="card tight">
              <h2>תורים קרובים</h2>
              <div className="list">{upcoming.map(row)}</div>
            </section>
          )}
          <section className="card tight">
            <h2>ביקורים קודמים</h2>
            {past.length === 0 ? <Empty icon="doctor">עוד אין סיכומי ביקור</Empty> : <div className="list">{past.map(row)}</div>}
          </section>
        </>
      )}
      <Fab label="ביקור אצל רופא" onClick={() => setAdding(true)} />
      {adding && <DoctorSheet onClose={() => setAdding(false)} />}
    </>
  );
}
