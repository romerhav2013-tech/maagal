import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { friendlyError, supabase } from '../lib/supabase';
import { must, useData } from '../lib/useData';
import { fullDate, toISODate } from '../lib/dates';
import type { Invite } from '../lib/types';
import { useCircle } from '../state/circle';
import { Avatar, ErrorBox, Field, Segmented, SubmitButton, toast } from '../components/ui';
import { Icon } from '../components/Icon';
import { appUrl } from '../lib/paths';
import { disablePush, enablePush, isIOS, isStandalone, localTestNotification, pushDiagnostics, pushSupported, sendTestPush, syncSubscription } from '../lib/push';

export default function SettingsPage() {
  const { circle, circles, selectCircle, isAdmin, peopleEnabled } = useCircle();
  const nav = useNavigate();

  async function signOut() {
    await disablePush().catch(() => {});
    await supabase.auth.signOut();
    localStorage.removeItem('maagal.circle');
    nav('/login', { replace: true });
  }

  return (
    <div className="stack-lg">
      <h1>הגדרות ובני משפחה</h1>
      {isAdmin && <InviteCard />}
      <PushCard />
      <MembersCard />
      {peopleEnabled && <PeopleCard />}
      <SplitCard />
      {isAdmin && <CircleNameCard />}
      <ProfileCard />
      <section className="card stack">
        <h2>המעגלים שלי</h2>
        {circles.length > 1 && (
          <div className="list">
            {circles.map((c) => (
              <button key={c.id} className="list-item" onClick={() => { selectCircle(c.id); nav('/'); }}>
                <span className="grow"><strong>{c.parent_name}</strong></span>
                {c.id === circle?.id ? <span className="tag done">פתוח עכשיו</span> : <Icon name="chevronL" size={22} />}
              </button>
            ))}
          </div>
        )}
        <button className="btn secondary block" onClick={() => nav('/new-circle')}><Icon name="plus" /> מעגל חדש (להורה נוסף)</button>
      </section>
      <LeaveCard />
      <button className="btn danger block" onClick={signOut}><Icon name="logout" /> יציאה מהחשבון</button>
      <p className="small muted center">המידע נשמר בצורה מאובטחת ונגיש רק לבני המשפחה שחברים במעגל.</p>
    </div>
  );
}

function PushCard() {
  const supported = pushSupported();
  const [state, setState] = useState<'loading' | 'off' | 'on' | 'denied'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [diag, setDiag] = useState('');

  useEffect(() => {
    if (!supported) return;
    pushDiagnostics().then(setDiag).catch(() => {});
    if (Notification.permission === 'denied') { setState('denied'); return; }
    syncSubscription().then((on) => setState(on ? 'on' : 'off')).catch(() => setState('off'));
  }, [supported]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'denied') setState('denied');
      else if (msg !== 'dismissed') setError(friendlyError(err));
    } finally { setBusy(false); }
  }

  const enable = () => run(async () => { await enablePush(); setState('on'); toast('ההתראות הופעלו'); });
  const disable = () => run(async () => { await disablePush(); setState('off'); toast('ההתראות כובו'); });
  const local = () => run(async () => {
    await localTestNotification();
    toast('הוצגה בדיקה מקומית – בדקו את שורת ההתראות');
  });
  const test = () => run(async () => {
    const sent = await sendTestPush();
    if (sent) toast('נשלחה התראת בדיקה – אמורה להגיע תוך כמה שניות');
    else setError('לא הצלחנו לשלוח לטלפון הזה. לחצו "כיבוי" ואז "הפעלת תזכורות" ונסו שוב.');
  });

  return (
    <section className="card stack" id="notifications">
      <div className="card-head" style={{ marginBottom: 0 }}>
        <Icon name="bell" /><h2>תזכורות בטלפון</h2>
        {state === 'on' && <span className="tag done"><Icon name="check" /> פועל</span>}
      </div>
      <p className="muted small">
        ב־8:00 בבוקר: מה יש היום – הביקורים שלך, תורים לרופא והמשימות שלך.
        ב־20:00: מה מחכה מחר. כל אחד מקבל רק את מה ששלו.
      </p>
      {!supported ? (
        isIOS() && !isStandalone() ? (
          <div className="info-box small">
            <b>באייפון:</b> קודם מוסיפים את מעגל למסך הבית – בספארי לוחצים על כפתור השיתוף ואז "הוספה למסך הבית".
            פותחים את האפליקציה מהאייקון וחוזרים לכאן.
          </div>
        ) : <p className="small muted">הדפדפן הזה לא תומך בהתראות. נסו בכרום.</p>
      ) : state === 'denied' ? (
        <div className="info-box small">
          ההתראות חסומות לאתר הזה. כדי לאפשר: לוחצים על הסמל שליד כתובת האתר ← הרשאות ← התראות ← לאפשר. ואז מרעננים את הדף.
        </div>
      ) : state === 'on' ? (
        <div className="two-cols">
          <button className="btn secondary" onClick={test} disabled={busy}>שליחת בדיקה</button>
          <button className="btn ghost" onClick={disable} disabled={busy}>כיבוי</button>
        </div>
      ) : (
        <button className="btn block" onClick={enable} disabled={busy || state === 'loading'}>
          <Icon name="bell" /> הפעלת תזכורות בטלפון הזה
        </button>
      )}
      {supported && state === 'on' && (
        <button className="btn ghost small" onClick={local} disabled={busy}>בדיקה מקומית (בלי שרת)</button>
      )}
      {state === 'on' && (
        <p className="small muted">
          הבדיקה נשלחה אבל לא הגיעה? בהגדרות הטלפון ← אפליקציות ← Chrome (או "מעגל") ← התראות – לוודא שהן מותרות,
          ושמצב "נא לא להפריע" כבוי.
        </p>
      )}
      <ErrorBox>{error}</ErrorBox>
      {diag && <p className="small muted" style={{ fontSize: '0.75rem' }}>{diag}</p>}
    </section>
  );
}

function PeopleCard() {
  const { circle, people, me, isAdmin, reload, nameOf } = useCircle();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.from('care_people').insert({ circle_id: circle!.id, name: name.trim() });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    setName('');
    await reload();
    toast('נוסף למעגל');
  }

  async function remove(id: string, n: string) {
    if (!confirm(`להסיר את ${n} מהמעגל? רישומים קיימים ביומן יישארו, בלי השם.`)) return;
    const { error } = await supabase.from('care_people').delete().eq('id', id);
    if (error) return setError(friendlyError(error));
    await reload();
    toast('הוסר');
  }

  return (
    <section className="card stack">
      <div className="card-head" style={{ marginBottom: 0 }}><Icon name="heart" /><h2>על מי שומרים</h2></div>
      <p className="muted small">חוץ מ{circle?.parent_name} אפשר להוסיף עוד אנשים (למשל ילדה שצריך לקחת). ביומן בוחרים את מי לוקחים או אצל מי מבקרים.</p>
      <div className="list">
        <div className="list-item"><span className="grow"><strong>{circle?.parent_name}</strong></span><span className="tag">המעגל של</span></div>
        {people.map((p) => (
          <div key={p.id} className="list-item">
            <span className="grow"><strong>{p.name}</strong><div className="small muted">נוסף על ידי {nameOf(p.created_by)}</div></span>
            {(isAdmin || p.created_by === me?.user_id) && (
              <button className="icon-btn" onClick={() => remove(p.id, p.name)} aria-label={`הסרת ${p.name}`}><Icon name="trash" /></button>
            )}
          </div>
        ))}
      </div>
      <form className="row" onSubmit={add}>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="שם, למשל אמילי" aria-label="שם להוספה" />
        <button className="btn small" disabled={busy || !name.trim()}><Icon name="plus" size={20} /> הוספה</button>
      </form>
      <ErrorBox>{error}</ErrorBox>
    </section>
  );
}

function InviteCard() {
  const { circle } = useCircle();
  const [params] = useSearchParams();
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const invites = useData(async () => must(
    await supabase.from('invites').select('*').eq('circle_id', circle!.id).eq('revoked', false)
      .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }),
  ) as Invite[], [circle?.id]);
  const urlOf = (token: string) => appUrl(`/join/${token}`);

  async function create() {
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.from('invites').insert({ circle_id: circle!.id }).select().single();
    setBusy(false);
    if (error) return setError(friendlyError(error));
    setLink(urlOf((data as Invite).token));
    invites.reload();
  }

  useEffect(() => { if (params.get('invite') === '1') create(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  async function share(url: string) {
    const text = `הצטרפות למעגל של ${circle?.parent_name} – כדי שנתאם יחד ביקורים, תרופות והוצאות:`;
    if (navigator.share) {
      try { await navigator.share({ title: 'הזמנה למעגל', text, url }); return; } catch { /* בוטל */ }
    }
    await navigator.clipboard?.writeText(`${text}\n${url}`);
    toast('הלינק הועתק – אפשר להדביק בוואטסאפ');
  }

  async function revoke(id: string) {
    await supabase.from('invites').update({ revoked: true }).eq('id', id);
    if (link && invites.data?.find((i) => i.id === id && urlOf(i.token) === link)) setLink(null);
    invites.reload();
  }

  return (
    <section className="card stack">
      <div className="card-head" style={{ marginBottom: 0 }}><Icon name="users" /><h2>הזמנת בני משפחה</h2></div>
      <p className="muted small">שולחים את הלינק לאחים (למשל בוואטסאפ). הלינק בתוקף 7 ימים, ואפשר לבטל אותו בכל רגע.</p>
      {link ? (
        <>
          <div className="input" dir="ltr" style={{ fontSize: '0.85rem', wordBreak: 'break-all', minHeight: 0 }}>{link}</div>
          <button className="btn block" onClick={() => share(link)}><Icon name="share" /> שליחת הלינק</button>
        </>
      ) : (
        <button className="btn block" onClick={create} disabled={busy}><Icon name="link" /> {busy ? 'רגע…' : 'יצירת לינק הזמנה'}</button>
      )}
      <ErrorBox>{error}</ErrorBox>
      {(invites.data?.length ?? 0) > 0 && (
        <details>
          <summary className="small" style={{ cursor: 'pointer', fontWeight: 600, minHeight: 36 }}>לינקים פעילים ({invites.data!.length})</summary>
          <div className="list">
            {invites.data!.map((i) => (
              <div key={i.id} className="list-item">
                <div className="grow small">נוצר {fullDate(toISODate(new Date(i.created_at)))} · בתוקף עד {fullDate(toISODate(new Date(i.expires_at)))}</div>
                <button className="btn small ghost" onClick={() => share(urlOf(i.token))}>שליחה</button>
                <button className="btn small danger" onClick={() => revoke(i.id)}>ביטול</button>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

function MembersCard() {
  const { circle, members, me, isAdmin, reload } = useCircle();
  async function call(fn: 'remove_member' | 'set_member_role', args: Record<string, string>, ok: string) {
    const { error } = await supabase.rpc(fn, { p_circle: circle!.id, ...args });
    if (error) return toast(friendlyError(error));
    toast(ok);
    reload();
  }
  return (
    <section className="card">
      <h2>בני המשפחה במעגל</h2>
      <div className="list">
        {members.map((m) => (
          <div key={m.user_id} className="list-item" style={{ flexWrap: 'wrap' }}>
            <Avatar member={m} />
            <div className="grow">
              <strong>{m.name}{m.user_id === me?.user_id && ' (אני)'}</strong>
              <div className="small muted">{m.role === 'admin' ? 'ניהול המעגל' : 'חברות במעגל'}</div>
            </div>
            {isAdmin && m.user_id !== me?.user_id && (
              <div className="row" style={{ gap: 6, flexBasis: '100%', justifyContent: 'flex-end', marginTop: -4 }}>
                <button className="btn small ghost" onClick={() => call('set_member_role', { p_user: m.user_id, p_role: m.role === 'admin' ? 'member' : 'admin' }, 'התפקיד עודכן')}>
                  {m.role === 'admin' ? 'ביטול ניהול' : 'מינוי למנהל'}
                </button>
                <button className="btn small danger" onClick={() => confirm(`להסיר את ${m.name} מהמעגל? הרשומות הקודמות יישארו.`) && call('remove_member', { p_user: m.user_id }, 'הוסר מהמעגל')}>
                  הסרה
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="small muted" style={{ marginTop: 8 }}>מנהלים יכולים להזמין, להסיר ולקבוע את חלוקת ההוצאות.</p>
    </section>
  );
}

function SplitCard() {
  const { circle, members, isAdmin, reload } = useCircle();
  const [mode, setMode] = useState(circle!.split_mode);
  const [shares, setShares] = useState<Record<string, string>>(() =>
    Object.fromEntries(members.map((m) => [m.user_id, m.share_pct != null ? String(Number(m.share_pct)) : String(Math.round(100 / members.length))])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = members.reduce((a, m) => a + (Number(shares[m.user_id]) || 0), 0);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (mode === 'custom' && Math.abs(total - 100) > 0.01) return setError(`סך האחוזים צריך להיות 100 (כרגע ${total})`);
    setBusy(true);
    setError(null);
    const p_shares = Object.fromEntries(members.map((m) => [m.user_id, Number(shares[m.user_id]) || 0]));
    const { error } = await supabase.rpc('set_split', { p_circle: circle!.id, p_mode: mode, p_shares });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    toast('החלוקה עודכנה להוצאות הבאות');
    reload();
  }

  if (!isAdmin) {
    return (
      <section className="card stack">
        <h2>חלוקת הוצאות</h2>
        <p>{circle!.split_mode === 'equal' ? `שווה בשווה בין ${members.length}` : members.map((m) => `${m.name} ${Number(m.share_pct ?? 0)}%`).join(' · ')}</p>
        <p className="small muted">רק מנהל המעגל יכול לשנות.</p>
      </section>
    );
  }
  return (
    <form className="card stack" onSubmit={submit}>
      <h2>חלוקת הוצאות</h2>
      <Segmented label="שיטת חלוקה" value={mode} onChange={setMode}
        options={[{ value: 'equal', label: 'שווה בשווה' }, { value: 'custom', label: 'לפי אחוזים' }]} />
      {mode === 'custom' && (
        <>
          {members.map((m) => (
            <div key={m.user_id} className="row">
              <Avatar member={m} size="sm" />
              <span className="spacer">{m.name}</span>
              <input className="input" style={{ width: 96, textAlign: 'center' }} inputMode="decimal" dir="ltr"
                value={shares[m.user_id] ?? ''} onChange={(e) => setShares({ ...shares, [m.user_id]: e.target.value })}
                aria-label={`אחוז של ${m.name}`} />
              <span>%</span>
            </div>
          ))}
          <p className={`small ${Math.abs(total - 100) > 0.01 ? '' : 'muted'}`} style={{ fontWeight: 700 }}>סה״כ: {total}%</p>
        </>
      )}
      <p className="small muted">השינוי חל על הוצאות חדשות בלבד. הוצאות קודמות נשארות לפי החלוקה שהייתה.</p>
      <ErrorBox>{error}</ErrorBox>
      <SubmitButton busy={busy}>שמירת החלוקה</SubmitButton>
    </form>
  );
}

function CircleNameCard() {
  const { circle, reload } = useCircle();
  const [name, setName] = useState(circle!.parent_name);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.from('circles').update({ parent_name: name.trim() }).eq('id', circle!.id);
    setBusy(false);
    if (error) return toast(friendlyError(error));
    toast('נשמר');
    reload();
  }
  return (
    <form className="card stack" onSubmit={submit}>
      <Field label="שם המעגל (על מי שומרים)">
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />
      </Field>
      <SubmitButton busy={busy} className="btn secondary block">שמירה</SubmitButton>
    </form>
  );
}

function ProfileCard() {
  const { myName, reload } = useCircle();
  const [name, setName] = useState(myName);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { data } = await supabase.auth.getUser();
    const { error } = await supabase.from('profiles').update({ display_name: name.trim() }).eq('id', data.user!.id);
    setBusy(false);
    if (error) return toast(friendlyError(error));
    toast('נשמר');
    reload();
  }
  return (
    <form className="card stack" onSubmit={submit}>
      <Field label="השם שלי" hint="כך רואים אותי בני המשפחה">
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />
      </Field>
      <SubmitButton busy={busy} className="btn secondary block">שמירה</SubmitButton>
    </form>
  );
}

function LeaveCard() {
  const { circle, me, reload } = useCircle();
  const nav = useNavigate();
  async function leave() {
    if (!confirm(`לעזוב את המעגל של ${circle!.parent_name}? לא תהיה לך יותר גישה למידע.`)) return;
    const { error } = await supabase.rpc('remove_member', { p_circle: circle!.id, p_user: me!.user_id });
    if (error) return toast(friendlyError(error));
    localStorage.removeItem('maagal.circle');
    await reload();
    nav('/', { replace: true });
  }
  return <button className="btn ghost block" onClick={leave} style={{ color: 'var(--danger)' }}>עזיבת המעגל</button>;
}
