import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { friendlyError, supabase } from '../lib/supabase';
import { must, notifyChanged, useData } from '../lib/useData';
import { fullDate, todayISO } from '../lib/dates';
import { computeBalances, formatMoney, simplifyDebts, toCents, type Debt } from '../lib/money';
import type { Expense, Settlement } from '../lib/types';
import { useCircle } from '../state/circle';
import { Avatar, Empty, ErrorBox, Fab, Field, MemberPicker, Sheet, Spinner, SubmitButton, toast } from '../components/ui';
import { Icon } from '../components/Icon';

export default function ExpensesPage() {
  const { circle, member, nameOf, me, members, isAdmin } = useCircle();
  const [sheet, setSheet] = useState<{ expense?: Expense } | null>(null);
  const [settle, setSettle] = useState<Debt | null>(null);
  const [showAll, setShowAll] = useState(false);
  const { data, loading, error } = useData(async () => {
    const [e, s] = await Promise.all([
      supabase.from('expenses').select('*').eq('circle_id', circle!.id).order('expense_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('settlements').select('*').eq('circle_id', circle!.id).order('settled_on', { ascending: false }),
    ]);
    return { expenses: must(e) as Expense[], settlements: must(s) as Settlement[] };
  }, [circle?.id]);

  const { balances, debts } = useMemo(() => {
    const b = computeBalances(data?.expenses ?? [], data?.settlements ?? []);
    return { balances: b, debts: simplifyDebts(b) };
  }, [data]);

  const items = useMemo(() => [
    ...(data?.expenses ?? []).map((e) => ({ type: 'e' as const, date: e.expense_date, e })),
    ...(data?.settlements ?? []).map((s) => ({ type: 's' as const, date: s.settled_on, s })),
  ].sort((a, b) => b.date.localeCompare(a.date)), [data]);

  const splitText = circle?.split_mode === 'custom'
    ? members.map((m) => `${m.name} ${Number(m.share_pct ?? 0)}%`).join(' · ')
    : `שווה בשווה בין ${members.length}`;
  const visible = showAll ? items : items.slice(0, 30);

  return (
    <div className="stack">
      <h1>הוצאות</h1>
      <ErrorBox>{error}</ErrorBox>
      {loading && !data ? <Spinner /> : (
        <>
          <section className="card">
            <h2>מי חייב למי</h2>
            {debts.length === 0 ? (
              <p className="muted" style={{ marginTop: 8 }}>הכול מאוזן – אף אחד לא חייב לאף אחד.</p>
            ) : (
              <div className="list">
                {debts.map((d) => {
                  const involved = d.from === me?.user_id || d.to === me?.user_id;
                  return (
                    <div key={`${d.from}-${d.to}`} className="debt-row">
                      <Avatar member={member(d.from)} size="sm" />
                      <div className="spacer">
                        <span className="muted">החזר מ</span><b>{nameOf(d.from)}</b> <span className="muted">ל</span><b>{nameOf(d.to)}</b>
                        <div className="amount">{formatMoney(d.amount)}</div>
                      </div>
                      {involved && <button className="btn soft small" onClick={() => setSettle(d)}>{d.from === me?.user_id ? 'העברתי' : 'קיבלתי'}</button>}
                    </div>
                  );
                })}
              </div>
            )}
            <details style={{ marginTop: 10 }}>
              <summary className="small" style={{ cursor: 'pointer', color: 'var(--primary)', fontWeight: 600, minHeight: 36 }}>איך זה מחושב?</summary>
              <div className="small stack" style={{ marginTop: 8, gap: 6 }}>
                <p>חלוקה נוכחית: {splitText}. {isAdmin && <Link to="/settings">שינוי</Link>}</p>
                {Object.entries(balances).map(([id, b]) => (
                  <p key={id}><b>{nameOf(id)}</b>: שולם {formatMoney(b.paid)} · החלק בהוצאות {formatMoney(b.fairShare)}
                    {(b.sentBack || b.receivedBack) ? `, החזרים ${formatMoney(b.sentBack - b.receivedBack)}` : ''}</p>
                ))}
                <p className="muted">כל הוצאה מתחלקת לפי החלוקה שהייתה בתוקף כשנרשמה.</p>
              </div>
            </details>
          </section>

          <section className="card tight">
            <h2>כל ההוצאות</h2>
            {items.length === 0 ? <Empty icon="wallet">עוד לא נרשמו הוצאות</Empty> : (
              <div className="list">
                {visible.map((it) => it.type === 'e' ? (
                  <button key={it.e.id} className="list-item" onClick={() => setSheet({ expense: it.e })}>
                    <Avatar member={member(it.e.paid_by)} size="sm" />
                    <div className="grow">
                      <strong>{it.e.description}</strong>
                      <div className="small muted">שולם ע״י {nameOf(it.e.paid_by)} · {fullDate(it.e.expense_date)}</div>
                    </div>
                    <span className="amount">{formatMoney(toCents(it.e.amount))}</span>
                  </button>
                ) : (
                  <div key={it.s.id} className="list-item">
                    <span className="feed-icon" style={{ width: 30, height: 30 }}><Icon name="swap" size={16} /></span>
                    <div className="grow">
                      <strong>החזר: {nameOf(it.s.from_user)} ← {nameOf(it.s.to_user)}</strong>
                      <div className="small muted">{fullDate(it.s.settled_on)}</div>
                    </div>
                    <span className="amount muted">{formatMoney(toCents(it.s.amount))}</span>
                  </div>
                ))}
              </div>
            )}
            {items.length > visible.length && <button className="btn ghost block" onClick={() => setShowAll(true)}>להציג הכול ({items.length})</button>}
          </section>
        </>
      )}
      <Fab label="הוצאה" onClick={() => setSheet({})} />
      {sheet && <ExpenseSheet expense={sheet.expense} splitText={splitText} onClose={() => setSheet(null)} />}
      {settle && <SettleSheet debt={settle} onClose={() => setSettle(null)} />}
    </div>
  );
}

function ExpenseSheet({ expense, splitText, onClose }: { expense?: Expense; splitText: string; onClose: () => void }) {
  const { circle, members, me, isAdmin } = useCircle();
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '');
  const [description, setDescription] = useState(expense?.description ?? '');
  const [date, setDate] = useState(expense?.expense_date ?? todayISO());
  const [paidBy, setPaidBy] = useState<string | null>(expense?.paid_by ?? me?.user_id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editable = !expense || expense.created_by === me?.user_id || expense.paid_by === me?.user_id || isAdmin;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = Number(amount.replace(/[^\d.]/g, ''));
    if (!(value > 0)) return setError('צריך לכתוב סכום');
    if (!paidBy) return setError('מי שילם?');
    setBusy(true);
    const row = { amount: value, description: description.trim(), expense_date: date, paid_by: paidBy };
    const res = expense
      ? await supabase.from('expenses').update(row).eq('id', expense.id)
      : await supabase.from('expenses').insert({ ...row, circle_id: circle!.id });
    setBusy(false);
    if (res.error) return setError(friendlyError(res.error));
    toast('נשמר');
    notifyChanged();
    onClose();
  }

  async function remove() {
    if (!expense || !confirm('למחוק את ההוצאה?')) return;
    const { error } = await supabase.from('expenses').delete().eq('id', expense.id);
    if (error) return setError(friendlyError(error));
    notifyChanged();
    onClose();
  }

  return (
    <Sheet title={expense ? 'פרטי הוצאה' : 'הוצאה חדשה'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <fieldset disabled={!editable} className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
          <Field label="סכום (₪)">
            <input inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} required
              placeholder="0" style={{ fontSize: '1.6rem', fontWeight: 800, textAlign: 'center' }} autoFocus={!expense} />
          </Field>
          <Field label="על מה?">
            <input value={description} onChange={(e) => setDescription(e.target.value)} required maxLength={120} placeholder="למשל: תרופות, מונית, קניות" />
          </Field>
          <div className="field">
            <span>מי שילם?</span>
            <MemberPicker members={members} value={paidBy} onChange={setPaidBy} />
          </div>
          <Field label="תאריך"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        </fieldset>
        {!expense && <p className="small muted">החלוקה: {splitText}</p>}
        <ErrorBox>{error}</ErrorBox>
        {editable && <SubmitButton busy={busy}>שמירה</SubmitButton>}
        {expense && editable && <button type="button" className="btn danger block" onClick={remove}>מחיקה</button>}
      </form>
    </Sheet>
  );
}

function SettleSheet({ debt, onClose }: { debt: Debt; onClose: () => void }) {
  const { circle, nameOf, me } = useCircle();
  const [amount, setAmount] = useState(String(debt.amount / 100));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const iPaid = debt.from === me?.user_id;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = Number(amount.replace(/[^\d.]/g, ''));
    if (!(value > 0)) return setError('צריך לכתוב סכום');
    setBusy(true);
    const { error } = await supabase.from('settlements').insert({ circle_id: circle!.id, from_user: debt.from, to_user: debt.to, amount: value });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    toast('ההחזר נרשם');
    notifyChanged();
    onClose();
  }

  return (
    <Sheet title="רישום החזר" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <p>{iPaid ? `העברתי ל${nameOf(debt.to)}` : `קיבלתי מ${nameOf(debt.from)}`}:</p>
        <Field label="סכום (₪)">
          <input inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} required
            style={{ fontSize: '1.6rem', fontWeight: 800, textAlign: 'center' }} />
        </Field>
        <ErrorBox>{error}</ErrorBox>
        <SubmitButton busy={busy}>רישום</SubmitButton>
      </form>
    </Sheet>
  );
}
