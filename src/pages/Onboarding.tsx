import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { friendlyError, supabase } from '../lib/supabase';
import { useData } from '../lib/useData';
import { useCircle } from '../state/circle';
import { ErrorBox, Field, Spinner, SubmitButton } from '../components/ui';
import { asset } from '../lib/paths';

export function NewCirclePage({ first }: { first?: boolean }) {
  const { selectCircle, reload, myName } = useCircle();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signOut() {
    await supabase.auth.signOut({ scope: 'local' });
    localStorage.removeItem('maagal.circle');
    nav('/login', { replace: true });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await supabase.rpc('create_circle', { p_parent_name: name.trim() });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    selectCircle(data as string);
    await reload();
    nav('/settings?invite=1', { replace: true });
  }

  return (
    <div className="auth-wrap">
      <div className="brand">
        <img src={asset('icon-192.png')} alt="" />
        <h1>{first ? `שלום${myName ? `, ${myName}` : ''}` : 'מעגל חדש'}</h1>
        <p className="muted">מעגל הוא קבוצה של בני המשפחה סביב הורה אחד.</p>
      </div>
      <form className="card stack" onSubmit={submit}>
        <Field label="על מי שומרים יחד?" hint="למשל: אמא רחל, אבא">
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} placeholder="אמא רחל" />
        </Field>
        <ErrorBox>{error}</ErrorBox>
        <SubmitButton busy={busy}>יצירת המעגל</SubmitButton>
        <p className="muted small center">בשלב הבא אפשר לשלוח לאחים לינק הזמנה.</p>
      </form>
      {first ? (
        <>
          <div className="info-box" style={{ marginTop: 16 }}>
            <b>קיבלת לינק הזמנה מאח או אחות?</b> פשוט פותחים אותו – אין צורך ליצור מעגל.
          </div>
          <button className="btn ghost" style={{ marginTop: 12 }} onClick={signOut}>יציאה מהחשבון</button>
        </>
      ) : (
        <Link to="/" className="btn ghost" style={{ marginTop: 12 }}>ביטול</Link>
      )}
    </div>
  );
}

export function JoinPage() {
  const { token = '' } = useParams();
  const { selectCircle, reload } = useCircle();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const info = useData(async () => {
    const { data, error } = await supabase.rpc('invite_info', { p_token: token });
    if (error) throw error;
    return (data as { parent_name: string; invited_by: string; valid: boolean; already_member: boolean }[])[0] ?? null;
  }, [token]);

  async function join() {
    setBusy(true);
    const { data, error } = await supabase.rpc('accept_invite', { p_token: token });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    selectCircle(data as string);
    await reload();
    nav('/', { replace: true });
  }

  const inv = info.data;
  return (
    <div className="auth-wrap">
      <div className="brand">
        <img src={asset('icon-192.png')} alt="" />
        <h1>הזמנה למעגל</h1>
      </div>
      <div className="card stack center">
        {info.loading ? <Spinner /> : !inv || !inv.valid ? (
          <>
            <p>הלינק הזה לא בתוקף (אולי פג תוקפו או שבוטל).</p>
            <p className="muted">אפשר לבקש לינק חדש ממי ששלח אותו.</p>
            <Link to="/" className="btn secondary block">למסך הבית</Link>
          </>
        ) : inv.already_member ? (
          <>
            <p>כבר הצטרפת למעגל של <b>{inv.parent_name}</b>.</p>
            <button className="btn block" onClick={join}>כניסה למעגל</button>
          </>
        ) : (
          <>
            <p style={{ fontSize: '1.15rem' }}>קיבלת הזמנה מ<b>{inv.invited_by}</b> להצטרף למעגל של</p>
            <p className="big-number">{inv.parent_name}</p>
            <p className="muted">אחרי ההצטרפות תהיה לך גישה ליומן הביקורים, התרופות, ביקורי הרופאים, ההוצאות והמשימות של המעגל.</p>
            <ErrorBox>{error}</ErrorBox>
            <button className="btn block" onClick={join} disabled={busy}>{busy ? 'רגע…' : 'הצטרפות'}</button>
          </>
        )}
        <ErrorBox>{info.error}</ErrorBox>
      </div>
    </div>
  );
}
