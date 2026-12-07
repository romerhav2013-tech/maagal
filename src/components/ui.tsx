import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import type { Member } from '../lib/types';

export function Spinner() {
  return <div className="spinner" role="status" aria-label="טוען" />;
}

export function ErrorBox({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <div className="error-box" role="alert">{children}</div>;
}

export function Empty({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <div>{children}</div>
    </div>
  );
}

export function Avatar({ member, size }: { member?: Member | null; size?: 'sm' | 'lg' }) {
  const c = member?.color ?? 'var(--m7)';
  return (
    <span className={`avatar ${size ?? ''}`} style={{ ['--c' as string]: c }} aria-hidden>
      {member?.initial ?? '?'}
    </span>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}{hint && <span className="hint">{hint}</span>}</span>
      {children}
    </label>
  );
}

/** גיליון תחתון לטפסים – נוח ליד אחת */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="סגירה"><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** בחירת בן משפחה בכפתורים גדולים */
export function MemberPicker({ members, value, onChange, allowNone, noneLabel = 'כל אחד' }: {
  members: Member[]; value: string | null; onChange: (id: string | null) => void;
  allowNone?: boolean; noneLabel?: string;
}) {
  return (
    <div className="chips">
      {allowNone && (
        <button type="button" className="chip" aria-pressed={value === null} onClick={() => onChange(null)}>
          {noneLabel}
        </button>
      )}
      {members.map((m) => (
        <button key={m.user_id} type="button" className="chip" aria-pressed={value === m.user_id}
          onClick={() => onChange(m.user_id)}>
          <span className="dot" style={{ ['--c' as string]: m.color }} />
          {m.name}
        </button>
      ))}
    </div>
  );
}

export function Fab({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="fab" onClick={onClick}>
      <Icon name="plus" /> {label}
    </button>
  );
}

let toastSetter: ((s: string | null) => void) | null = null;
export const toast = (msg: string) => toastSetter?.(msg);

export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    toastSetter = setMsg;
    return () => { toastSetter = null; };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

/** כפתור שמציג "רגע..." בזמן שמירה */
export function SubmitButton({ busy, children, className = 'btn block' }: { busy: boolean; children: ReactNode; className?: string }) {
  return (
    <button type="submit" className={className} disabled={busy}>
      {busy ? 'רגע…' : children}
    </button>
  );
}
