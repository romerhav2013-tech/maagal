import { useState, type FormEvent } from 'react';
import { friendlyError, supabase } from '../lib/supabase';
import { notifyChanged } from '../lib/useData';
import { fullDate, hhmm, todayISO, dayName } from '../lib/dates';
import type { Visit } from '../lib/types';
import { useCircle } from '../state/circle';
import { ErrorBox, Field, MemberPicker, Segmented, Sheet, SubmitButton, toast } from './ui';

export const KIND_LABEL = { visit: 'ביקור', shift: 'תורנות' } as const;

export function visitTime(v: Pick<Visit, 'start_time' | 'end_time'>) {
  if (!v.start_time) return '';
  // בידוד LTR כדי שטווח השעות לא יתהפך בתוך טקסט עברי
  return v.end_time ? `\u2066${hhmm(v.start_time)}–${hhmm(v.end_time)}\u2069` : hhmm(v.start_time);
}

export function canEditVisit(v: Visit, me: string | undefined, isAdmin: boolean) {
  return isAdmin || v.user_id === me || v.created_by === me;
}

/** הוספה / עריכה של ביקור או תורנות */
export function VisitSheet({ visit, date, onClose }: { visit?: Visit; date?: string; onClose: () => void }) {
  const { circle, members, me, isAdmin } = useCircle();
  const [form, setForm] = useState({
    visit_date: visit?.visit_date ?? date ?? todayISO(),
    kind: visit?.kind ?? 'visit',
    user_id: visit?.user_id ?? me?.user_id ?? null,
    start_time: hhmm(visit?.start_time),
    end_time: hhmm(visit?.end_time),
    status: visit?.status ?? ((date ?? todayISO()) < todayISO() ? 'done' : 'planned'),
    note: visit?.note ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const editable = !visit || canEditVisit(visit, me?.user_id, isAdmin);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.user_id) return setError('צריך לבחור מי מגיע');
    setBusy(true);
    const row = {
      visit_date: form.visit_date, kind: form.kind, user_id: form.user_id,
      start_time: form.start_time || null, end_time: form.end_time || null,
      status: form.status, note: form.note.trim() || null,
    };
    const res = visit
      ? await supabase.from('visits').update(row).eq('id', visit.id)
      : await supabase.from('visits').insert({ ...row, circle_id: circle!.id });
    setBusy(false);
    if (res.error) return setError(friendlyError(res.error));
    toast(visit ? 'נשמר' : 'נרשם ביומן');
    notifyChanged();
    onClose();
  }

  async function remove() {
    if (!visit || !confirm('למחוק את הרישום מהיומן?')) return;
    const { error } = await supabase.from('visits').delete().eq('id', visit.id);
    if (error) return setError(friendlyError(error));
    toast('נמחק');
    notifyChanged();
    onClose();
  }

  return (
    <Sheet title={visit ? 'פרטי הביקור' : 'הרשמה ליומן'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <fieldset disabled={!editable} className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
          <Segmented label="סוג" value={form.kind} onChange={(v) => set('kind', v)}
            options={[{ value: 'visit', label: 'ביקור' }, { value: 'shift', label: 'תורנות (לילה / יום)' }]} />
          <Field label="תאריך" hint={dayName(form.visit_date)}>
            <input type="date" value={form.visit_date} onChange={(e) => set('visit_date', e.target.value)} required />
          </Field>
          <div className="two-cols">
            <Field label="משעה"><input type="time" value={form.start_time} onChange={(e) => set('start_time', e.target.value)} /></Field>
            <Field label="עד שעה"><input type="time" value={form.end_time} onChange={(e) => set('end_time', e.target.value)} /></Field>
          </div>
          <div className="field">
            <span>מי מגיע?</span>
            <MemberPicker members={members} value={form.user_id} onChange={(v) => set('user_id', v)} />
          </div>
          {(visit || form.visit_date <= todayISO()) && (
            <>
              <label className="row" style={{ minHeight: 48 }}>
                <input type="checkbox" style={{ width: 26, height: 26 }} checked={form.status === 'done'}
                  onChange={(e) => set('status', e.target.checked ? 'done' : 'planned')} />
                <b>הביקור התקיים</b>
              </label>
              <Field label="הערה" hint="מצב רוח, מה היה חסר">
                <textarea value={form.note} onChange={(e) => set('note', e.target.value)} maxLength={1000} />
              </Field>
            </>
          )}
        </fieldset>
        {!editable && <p className="muted small">רק מי שנרשם, מי שיצר את הרישום או מנהל המעגל יכולים לערוך.</p>}
        <ErrorBox>{error}</ErrorBox>
        {editable && <SubmitButton busy={busy}>{visit ? 'שמירה' : 'הרשמה'}</SubmitButton>}
        {visit && editable && <button type="button" className="btn danger block" onClick={remove}>מחיקה מהיומן</button>}
      </form>
    </Sheet>
  );
}

/** "ביקרתי" – סימון מהיר עם הערה קצרה */
export function DoneSheet({ visit, onClose }: { visit: Visit; onClose: () => void }) {
  const { circle } = useCircle();
  const [note, setNote] = useState(visit.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.from('visits').update({ status: 'done', note: note.trim() || null }).eq('id', visit.id);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    toast('תודה! הביקור סומן');
    notifyChanged();
    onClose();
  }

  return (
    <Sheet title={visit.kind === 'shift' ? 'סיימתי תורנות' : 'ביקרתי'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <p className="muted">{fullDate(visit.visit_date)} {visitTime(visit) && `· ${visitTime(visit)}`}</p>
        <Field label={`איך היה? (לא חובה)`} hint="זה יופיע בעדכונים לכל המשפחה">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} autoFocus
            placeholder={`למשל: ${circle?.parent_name ?? 'אמא'} במצב רוח טוב, חסר חלב`} />
        </Field>
        <ErrorBox>{error}</ErrorBox>
        <SubmitButton busy={busy}>סימון ושמירה</SubmitButton>
      </form>
    </Sheet>
  );
}
