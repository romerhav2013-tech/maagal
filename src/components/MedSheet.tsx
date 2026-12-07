import { useState, type FormEvent } from 'react';
import { friendlyError, supabase } from '../lib/supabase';
import { notifyChanged } from '../lib/useData';
import type { Medication } from '../lib/types';
import { useCircle } from '../state/circle';
import { ErrorBox, Field, Sheet, SubmitButton, toast } from './ui';
import { Icon } from './Icon';

const PRESET_TIMES = ['07:00', '08:00', '12:00', '14:00', '18:00', '20:00', '22:00'];

/** הוספה / עריכה של תרופה. בעריכה חובה לכתוב סיבה – היא נשמרת בהיסטוריה */
export function MedSheet({ med, onClose }: { med?: Medication; onClose: () => void }) {
  const { circle } = useCircle();
  const [name, setName] = useState(med?.name ?? '');
  const [dosage, setDosage] = useState(med?.dosage ?? '');
  const [times, setTimes] = useState<string[]>(med?.times ?? []);
  const [custom, setCustom] = useState('');
  const [instructions, setInstructions] = useState(med?.instructions ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (t: string) => setTimes((ts) => (ts.includes(t) ? ts.filter((x) => x !== t) : [...ts, t].sort()));
  const allTimes = [...new Set([...PRESET_TIMES, ...times])].sort();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (med && !reason.trim()) return setError('כתבו בקצרה למה התרופה השתנתה (למשל: לפי ד״ר כהן)');
    setBusy(true);
    const row = { name: name.trim(), dosage: dosage.trim(), times, instructions: instructions.trim(), change_reason: reason.trim() || null };
    const res = med
      ? await supabase.from('medications').update(row).eq('id', med.id)
      : await supabase.from('medications').insert({ ...row, circle_id: circle!.id });
    setBusy(false);
    if (res.error) return setError(friendlyError(res.error));
    toast(med ? 'השינוי נשמר בהיסטוריה' : 'התרופה נוספה');
    notifyChanged();
    onClose();
  }

  return (
    <Sheet title={med ? `שינוי: ${med.name}` : 'תרופה חדשה'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="שם התרופה">
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
        </Field>
        <Field label="מינון" hint="למשל: 5 מ״ג, כדור אחד">
          <input value={dosage} onChange={(e) => setDosage(e.target.value)} maxLength={80} />
        </Field>
        <div className="field">
          <span>שעות נטילה</span>
          <div className="chips">
            {allTimes.map((t) => (
              <button key={t} type="button" className="chip" aria-pressed={times.includes(t)} onClick={() => toggle(t)} dir="ltr">{t}</button>
            ))}
          </div>
          <div className="row">
            <input className="input" type="time" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="שעה אחרת" />
            <button type="button" className="btn soft small" disabled={!custom}
              onClick={() => { if (custom && !times.includes(custom)) setTimes([...times, custom].sort()); setCustom(''); }}>
              <Icon name="plus" size={18} /> שעה אחרת
            </button>
          </div>
        </div>
        <Field label="הוראות" hint="למשל: אחרי האוכל">
          <input value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={300} />
        </Field>
        <Field label={med ? 'למה השתנה?' : 'מקור'} hint={med ? 'חובה – נשמר בהיסטוריה' : 'לא חובה, למשל: מרשם מד״ר כהן'}>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} required={!!med} />
        </Field>
        <ErrorBox>{error}</ErrorBox>
        <SubmitButton busy={busy}>{med ? 'שמירת השינוי' : 'הוספה'}</SubmitButton>
      </form>
    </Sheet>
  );
}

/** הפסקה או חידוש של תרופה – גם כאן עם סיבה */
export function StopSheet({ med, onClose }: { med: Medication; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stopping = med.active;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.from('medications').update({ active: !med.active, change_reason: reason.trim() }).eq('id', med.id);
    setBusy(false);
    if (error) return setError(friendlyError(error));
    toast(stopping ? 'התרופה סומנה כמופסקת' : 'התרופה חזרה לרשימה');
    notifyChanged();
    onClose();
  }

  return (
    <Sheet title={stopping ? `הפסקת ${med.name}` : `חידוש ${med.name}`} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="סיבה" hint="חובה – נשמר בהיסטוריה">
          <input value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={200} autoFocus
            placeholder={stopping ? 'למשל: הרופא הורה להפסיק' : 'למשל: לפי הוראת הרופא'} />
        </Field>
        <ErrorBox>{error}</ErrorBox>
        <SubmitButton busy={busy}>{stopping ? 'הפסקה' : 'חידוש'}</SubmitButton>
      </form>
    </Sheet>
  );
}
