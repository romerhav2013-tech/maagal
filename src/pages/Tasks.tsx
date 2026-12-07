import { useState, type FormEvent } from 'react';
import { friendlyError, supabase } from '../lib/supabase';
import { must, notifyChanged, useData } from '../lib/useData';
import { friendlyDate, todayISO, timeAgo } from '../lib/dates';
import type { Task } from '../lib/types';
import { useCircle } from '../state/circle';
import { Avatar, Empty, ErrorBox, Fab, Field, MemberPicker, Segmented, Sheet, Spinner, SubmitButton, toast } from '../components/ui';
import { Icon } from '../components/Icon';

export async function toggleTask(t: Task) {
  const { error } = await supabase.from('tasks').update({ done_at: t.done_at ? null : new Date().toISOString() }).eq('id', t.id);
  if (error) return toast(friendlyError(error));
  if (!t.done_at) toast('כל הכבוד! המשימה סומנה כבוצעה');
  notifyChanged();
}

export function TaskRow({ t, onOpen }: { t: Task; onOpen: () => void }) {
  const { member, nameOf } = useCircle();
  const today = todayISO();
  const overdue = !t.done_at && t.due_date && t.due_date < today;
  return (
    <div className={`list-item ${t.done_at ? 'task-done' : ''}`}>
      <button className={`check ${t.done_at ? 'on' : ''}`} onClick={() => toggleTask(t)}
        aria-label={t.done_at ? `לבטל סימון: ${t.title}` : `לסמן כבוצע: ${t.title}`} aria-pressed={!!t.done_at}>
        {t.done_at && <Icon name="check" />}
      </button>
      <button className="grow" onClick={onOpen} style={{ background: 'none', border: 0, textAlign: 'start', padding: 0, cursor: 'pointer' }}>
        <strong>{t.title}</strong>
        <div className="row wrap small muted" style={{ gap: 6, marginTop: 2 }}>
          {t.done_at ? (
            <span>בוצע {timeAgo(t.done_at)} · {nameOf(t.done_by)}</span>
          ) : (
            <>
              {t.due_date && (
                <span className={`tag ${overdue ? 'attention' : ''}`}>
                  {overdue && <Icon name="clock" />} {overdue ? 'היה ל־' : 'עד '}{friendlyDate(t.due_date)}
                </span>
              )}
              <span>{t.assignee ? nameOf(t.assignee) : 'עוד לא נבחר אחראי'}</span>
            </>
          )}
        </div>
      </button>
      {t.assignee && !t.done_at && <Avatar member={member(t.assignee)} size="sm" />}
    </div>
  );
}

export default function TasksPage() {
  const { circle, me } = useCircle();
  const [tab, setTab] = useState<'open' | 'mine' | 'done'>('open');
  const [sheet, setSheet] = useState<{ task?: Task } | null>(null);
  const { data, loading, error } = useData(async () => must(
    await supabase.from('tasks').select('*').eq('circle_id', circle!.id)
      .order('done_at', { ascending: false, nullsFirst: true }).order('due_date', { nullsFirst: false }).limit(300),
  ) as Task[], [circle?.id]);

  const all = data ?? [];
  const open = all.filter((t) => !t.done_at);
  const list = tab === 'done' ? all.filter((t) => t.done_at)
    : tab === 'mine' ? open.filter((t) => t.assignee === me?.user_id) : open;

  return (
    <div className="stack">
      <h1>משימות</h1>
      <Segmented label="סינון" value={tab} onChange={setTab} options={[
        { value: 'open', label: `פתוחות (${open.length})` },
        { value: 'mine', label: 'שלי' },
        { value: 'done', label: 'בוצעו' },
      ]} />
      <ErrorBox>{error}</ErrorBox>
      {loading && !data ? <Spinner /> : (
        <div className="card tight">
          {list.length === 0 ? (
            <Empty icon="tasks">{tab === 'done' ? 'עוד לא סומנו משימות כבוצעות' : 'אין משימות פתוחות. איזה כיף!'}</Empty>
          ) : (
            <div className="list">{list.map((t) => <TaskRow key={t.id} t={t} onOpen={() => setSheet({ task: t })} />)}</div>
          )}
        </div>
      )}
      <Fab label="משימה" onClick={() => setSheet({})} />
      {sheet && <TaskSheet task={sheet.task} onClose={() => setSheet(null)} />}
    </div>
  );
}

export function TaskSheet({ task, onClose }: { task?: Task; onClose: () => void }) {
  const { circle, members, me, isAdmin } = useCircle();
  const [title, setTitle] = useState(task?.title ?? '');
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [assignee, setAssignee] = useState<string | null>(task ? task.assignee : null);
  const [due, setDue] = useState(task?.due_date ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const row = { title: title.trim(), notes: notes.trim(), assignee, due_date: due || null };
    const res = task
      ? await supabase.from('tasks').update(row).eq('id', task.id)
      : await supabase.from('tasks').insert({ ...row, circle_id: circle!.id });
    setBusy(false);
    if (res.error) return setError(friendlyError(res.error));
    toast(task ? 'נשמר' : 'המשימה נוספה');
    notifyChanged();
    onClose();
  }

  async function remove() {
    if (!task || !confirm('למחוק את המשימה?')) return;
    const { error } = await supabase.from('tasks').delete().eq('id', task.id);
    if (error) return setError(friendlyError(error));
    notifyChanged();
    onClose();
  }

  return (
    <Sheet title={task ? 'עריכת משימה' : 'משימה חדשה'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="מה צריך לעשות?">
          <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} placeholder="למשל: לחדש מרשם" />
        </Field>
        <div className="field">
          <span>מי אחראי?</span>
          <MemberPicker members={members} value={assignee} onChange={setAssignee} allowNone noneLabel="עוד לא החלטנו" />
        </div>
        <Field label="עד מתי?" hint="לא חובה">
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="פרטים" hint="לא חובה">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
        </Field>
        <ErrorBox>{error}</ErrorBox>
        <SubmitButton busy={busy}>{task ? 'שמירה' : 'הוספה'}</SubmitButton>
        {task && (task.created_by === me?.user_id || isAdmin) && (
          <button type="button" className="btn danger block" onClick={remove}>מחיקת המשימה</button>
        )}
      </form>
    </Sheet>
  );
}
