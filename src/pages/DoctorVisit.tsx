import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { friendlyError, supabase } from '../lib/supabase';
import { must, notifyChanged, useData } from '../lib/useData';
import { signedUrls } from '../lib/images';
import { fullDate, friendlyDate, hhmm, todayISO } from '../lib/dates';
import type { DoctorVisit } from '../lib/types';
import { useCircle } from '../state/circle';
import { ErrorBox, Spinner, toast } from '../components/ui';
import { Icon } from '../components/Icon';
import { DoctorSheet } from '../components/DoctorSheet';

export default function DoctorVisitPage() {
  const { id = '' } = useParams();
  const { nameOf, me, isAdmin, forWhom } = useCircle();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const { data, loading, error } = useData(async () => {
    const visit = must(await supabase.from('doctor_visits').select('*').eq('id', id).single()) as DoctorVisit;
    const urls = await signedUrls(visit.attachments);
    return { visit, urls };
  }, [id]);

  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorBox>{error ?? 'לא נמצא'}</ErrorBox>;
  const { visit, urls } = data;
  const canEdit = visit.created_by === me?.user_id || isAdmin;
  const future = visit.visit_date >= todayISO();

  async function removePhoto(path: string) {
    if (!confirm('למחוק את התמונה?')) return;
    const { error } = await supabase.from('doctor_visits')
      .update({ attachments: visit.attachments.filter((p) => p !== path) }).eq('id', visit.id);
    if (error) return toast(friendlyError(error));
    await supabase.storage.from('attachments').remove([path]);
    setOpen(null);
    notifyChanged();
  }

  async function remove() {
    if (!confirm('למחוק את הביקור ואת התמונות שלו?')) return;
    const { error } = await supabase.from('doctor_visits').delete().eq('id', visit.id);
    if (error) return toast(friendlyError(error));
    if (visit.attachments.length) await supabase.storage.from('attachments').remove(visit.attachments);
    notifyChanged();
    nav('/health?tab=doctors', { replace: true });
  }

  return (
    <div className="stack">
      <Link to="/health?tab=doctors" className="btn ghost small" style={{ alignSelf: 'flex-start' }}><Icon name="chevronR" size={20} /> לכל הביקורים</Link>
      <div className="card stack">
        <div>
          <h1>{visit.doctor_name}</h1>
          <p className="muted">{forWhom(visit.person_id) && `${forWhom(visit.person_id)} · `}{visit.specialty && `${visit.specialty} · `}{future ? `תור ${friendlyDate(visit.visit_date)}` : fullDate(visit.visit_date)}{visit.visit_time && ` · ${hhmm(visit.visit_time)}`}</p>
        </div>
        {visit.summary && <div><h3>{future ? 'מטרת התור' : 'סיכום'}</h3><p style={{ whiteSpace: 'pre-wrap' }}>{visit.summary}</p></div>}
        {visit.follow_up && <div className="info-box"><h3>המשך טיפול</h3><p style={{ whiteSpace: 'pre-wrap' }}>{visit.follow_up}</p></div>}
        <p className="small muted">נרשם על ידי {nameOf(visit.created_by)}</p>
        {canEdit && <button className="btn secondary block" onClick={() => setEdit(true)}><Icon name="edit" /> עריכה והוספת תמונות</button>}
      </div>
      {visit.attachments.length > 0 && (
        <section className="card">
          <h2 style={{ marginBottom: 10 }}>תמונות</h2>
          <div className="thumbs">
            {visit.attachments.map((p, i) => (
              <button key={p} className="thumb" onClick={() => setOpen(p)} aria-label={`תמונה ${i + 1}`}>
                {urls[p] ? <img src={urls[p]} alt="" loading="lazy" /> : null}
              </button>
            ))}
          </div>
        </section>
      )}
      {canEdit && <button className="btn danger block" onClick={remove}><Icon name="trash" /> מחיקת הביקור</button>}
      {open && (
        <div className="lightbox" role="dialog" aria-label="תמונה">
          <div className="row">
            <button className="icon-btn" onClick={() => setOpen(null)} aria-label="סגירה"><Icon name="close" /></button>
            <span className="spacer" />
            <a className="icon-btn" href={urls[open]} target="_blank" rel="noreferrer" aria-label="פתיחה בגודל מלא"><Icon name="share" /></a>
            {canEdit && <button className="icon-btn" onClick={() => removePhoto(open)} aria-label="מחיקת התמונה"><Icon name="trash" /></button>}
          </div>
          <img src={urls[open]} alt="" />
        </div>
      )}
      {edit && <DoctorSheet visit={visit} onClose={() => setEdit(false)} />}
    </div>
  );
}
