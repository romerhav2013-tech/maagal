import { useRef, useState, type FormEvent } from 'react';
import { friendlyError, supabase } from '../lib/supabase';
import { notifyChanged } from '../lib/useData';
import { uploadAttachment } from '../lib/images';
import { todayISO } from '../lib/dates';
import type { DoctorVisit } from '../lib/types';
import { useCircle } from '../state/circle';
import { ErrorBox, Field, Sheet, SubmitButton, toast } from './ui';
import { Icon } from './Icon';
import { PersonPicker } from './VisitSheets';

export function DoctorSheet({ visit, onClose, onSaved }: { visit?: DoctorVisit; onClose: () => void; onSaved?: (id: string) => void }) {
  const { circle, doctorPeopleEnabled } = useCircle();
  const [personId, setPersonId] = useState<string | null>(visit?.person_id ?? null);
  const [form, setForm] = useState({
    visit_date: visit?.visit_date ?? todayISO(),
    visit_time: visit?.visit_time ? visit.visit_time.slice(0, 5) : '',
    doctor_name: visit?.doctor_name ?? '',
    specialty: visit?.specialty ?? '',
    summary: visit?.summary ?? '',
    follow_up: visit?.follow_up ?? '',
  });
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const paths: string[] = [];
      for (const f of files) paths.push(await uploadAttachment(circle!.id, f));
      const row = {
        ...form, visit_time: form.visit_time || null, doctor_name: form.doctor_name.trim(), specialty: form.specialty.trim(),
        summary: form.summary.trim(), follow_up: form.follow_up.trim(),
        attachments: [...(visit?.attachments ?? []), ...paths],
        ...(personId || visit?.person_id ? { person_id: personId } : {}),
      };
      const res = visit
        ? await supabase.from('doctor_visits').update(row).eq('id', visit.id).select('id').single()
        : await supabase.from('doctor_visits').insert({ ...row, circle_id: circle!.id }).select('id').single();
      if (res.error) throw res.error;
      toast('נשמר');
      notifyChanged();
      onSaved?.(res.data.id);
      onClose();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  const future = form.visit_date > todayISO();
  return (
    <Sheet title={visit ? 'עריכת ביקור אצל רופא' : 'ביקור אצל רופא'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {doctorPeopleEnabled && (
          <div className="field">
            <span>למי התור?</span>
            <PersonPicker value={personId} onChange={setPersonId} />
          </div>
        )}
        <div className="two-cols">
          <Field label="תאריך">
            <input type="date" value={form.visit_date} onChange={(e) => set('visit_date', e.target.value)} required />
          </Field>
          <Field label="שעה">
            <input type="time" value={form.visit_time} onChange={(e) => set('visit_time', e.target.value)} />
          </Field>
        </div>
        {future && <p className="small muted" style={{ marginTop: -4 }}>תור עתידי – כל המשפחה תקבל תזכורת בערב שלפני ובבוקר.</p>}
        <div className="two-cols">
          <Field label="רופא/ה"><input value={form.doctor_name} onChange={(e) => set('doctor_name', e.target.value)} required maxLength={80} placeholder="ד״ר כהן" /></Field>
          <Field label="תחום"><input value={form.specialty} onChange={(e) => set('specialty', e.target.value)} maxLength={80} placeholder="משפחה" /></Field>
        </div>
        <Field label={future ? 'מטרת התור' : 'סיכום'} hint="מה נאמר, מה נבדק">
          <textarea value={form.summary} onChange={(e) => set('summary', e.target.value)} maxLength={4000} />
        </Field>
        <Field label="המשך טיפול" hint="בדיקות, תורים, שינויים בתרופות">
          <textarea value={form.follow_up} onChange={(e) => set('follow_up', e.target.value)} maxLength={2000} />
        </Field>
        <div className="field">
          <span>תמונות<span className="hint">הפניה, מרשם, סיכום ביקור</span></span>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden
            onChange={(e) => setFiles([...files, ...Array.from(e.target.files ?? [])])} />
          <button type="button" className="btn secondary block" onClick={() => fileRef.current?.click()}>
            <Icon name="camera" /> צילום או בחירת תמונה
          </button>
          {files.length > 0 && <p className="small muted">{files.length} תמונות חדשות יעלו בשמירה</p>}
        </div>
        <ErrorBox>{error}</ErrorBox>
        <SubmitButton busy={busy}>שמירה</SubmitButton>
      </form>
    </Sheet>
  );
}
