import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { friendlyError, supabase } from '../lib/supabase';
import { useAuth } from '../state/auth';
import { ErrorBox, Field, Segmented, SubmitButton, toast } from '../components/ui';
import { appUrl, asset } from '../lib/paths';

const showDemo = import.meta.env.VITE_DEMO_HINT === 'true';

function Brand({ subtitle }: { subtitle?: string }) {
  return (
    <div className="brand">
      <img src={asset('icon-192.png')} alt="" />
      <h1>מעגל</h1>
      <p className="muted">{subtitle ?? 'מתאמים יחד את הטיפול בהורה – במקום אחד, שקוף לכל המשפחה'}</p>
    </div>
  );
}

export function LoginPage() {
  const [params] = useSearchParams();
  const next = params.get('next') || '/';
  const invited = next.startsWith('/join/');
  const [mode, setMode] = useState<'in' | 'up'>(invited ? 'up' : 'in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        if (password.length < 8) throw new Error('הסיסמה קצרה מדי (לפחות 8 תווים)');
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(), password,
          options: { data: { display_name: name.trim() }, emailRedirectTo: appUrl(next) },
        });
        if (error) throw error;
        if (!data.session) setCheckEmail(true);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  if (checkEmail) {
    return (
      <div className="auth-wrap">
        <Brand />
        <div className="card stack center">
          <h2>כמעט שם!</h2>
          <p>שלחנו מייל אישור אל <b dir="ltr">{email}</b>. לוחצים על הלינק במייל וחוזרים לכאן.</p>
          <button className="btn secondary block" onClick={() => { setCheckEmail(false); setMode('in'); }}>כבר אישרתי – כניסה</button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-wrap">
      <Brand />
      {invited && <div className="info-box" style={{ marginBottom: 16 }}>הוזמנתם להצטרף למעגל משפחתי. כדי להמשיך צריך להירשם או להיכנס.</div>}
      <form className="card stack" onSubmit={submit}>
        <Segmented label="כניסה או הרשמה" value={mode} onChange={(m) => { setMode(m); setError(null); }}
          options={[{ value: 'in', label: 'כניסה' }, { value: 'up', label: 'הרשמה' }]} />
        {mode === 'up' && (
          <Field label="השם שלך" hint="כך יראו אותך בני המשפחה">
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} autoComplete="given-name" />
          </Field>
        )}
        <Field label="אימייל">
          <input type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" inputMode="email" />
        </Field>
        <Field label="סיסמה" hint={mode === 'up' ? 'לפחות 8 תווים' : undefined}>
          <input type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} required
            minLength={mode === 'up' ? 8 : undefined} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} />
        </Field>
        <ErrorBox>{error}</ErrorBox>
        <SubmitButton busy={busy}>{mode === 'in' ? 'כניסה' : 'יצירת חשבון'}</SubmitButton>
        {mode === 'in' && <Link to="/reset" className="btn ghost">שכחתי סיסמה</Link>}
      </form>
      {showDemo && (
        <div className="info-box small" style={{ marginTop: 16 }}>
          <b>רוצים לנסות?</b> משתמש דמו: <span dir="ltr">dana@example.com</span> · סיסמה <span dir="ltr">Demo1234!</span>
        </div>
      )}
    </div>
  );
}

export function ResetRequestPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: appUrl('/reset') });
    setBusy(false);
    if (error) setError(friendlyError(error));
    else setSent(true);
  }

  return (
    <div className="auth-wrap">
      <Brand subtitle="איפוס סיסמה" />
      <form className="card stack" onSubmit={submit}>
        {sent ? (
          <p>אם יש חשבון עם האימייל הזה, נשלח אליו לינק לבחירת סיסמה חדשה. כדאי לבדוק גם בתיקיית הספאם.</p>
        ) : (
          <>
            <Field label="האימייל שאיתו נרשמת">
              <input type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            </Field>
            <ErrorBox>{error}</ErrorBox>
            <SubmitButton busy={busy}>שליחת לינק לאיפוס</SubmitButton>
          </>
        )}
        <Link to="/login" className="btn ghost">חזרה לכניסה</Link>
      </form>
    </div>
  );
}

export function NewPasswordPage() {
  const { doneRecovering } = useAuth();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    toast('הסיסמה עודכנה');
    window.history.replaceState(null, '', import.meta.env.BASE_URL);
    doneRecovering();
  }

  return (
    <div className="auth-wrap">
      <Brand subtitle="בחירת סיסמה חדשה" />
      <form className="card stack" onSubmit={submit}>
        <Field label="סיסמה חדשה" hint="לפחות 8 תווים">
          <input type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" />
        </Field>
        <ErrorBox>{error}</ErrorBox>
        <SubmitButton busy={busy}>שמירה</SubmitButton>
      </form>
    </div>
  );
}
