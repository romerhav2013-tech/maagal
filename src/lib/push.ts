// התראות לטלפון (Web Push): הרשמה, ביטול ובדיקה
import { supabase } from './supabase';

const KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

export const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
export const pushSupported = () =>
  !!KEY && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (b64url + '='.repeat((4 - (b64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function save(sub: PushSubscription) {
  const j = sub.toJSON();
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth,
  });
  if (error) throw error;
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/** מסנכרן את המכשיר מול השרת (למשל אם משתמש אחר התחבר באותו טלפון) */
export async function syncSubscription(): Promise<boolean> {
  const sub = await currentSubscription();
  if (!sub || Notification.permission !== 'granted') return false;
  await save(sub);
  return true;
}

/** הרשמה מחדש: מבטלים את ההרשמה הקיימת (שאולי פגה) ונרשמים מחדש לשירות ההתראות */
async function freshSubscription(): Promise<PushSubscription> {
  const reg = await navigator.serviceWorker.ready;
  const old = await reg.pushManager.getSubscription();
  if (old) {
    await supabase.from('push_subscriptions').delete().eq('endpoint', old.endpoint);
    await old.unsubscribe().catch(() => {});
  }
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(KEY!) });
}

export async function enablePush(): Promise<void> {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'denied' : 'dismissed');
  await save(await freshSubscription());
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

async function invokeTest(): Promise<number> {
  const { data, error } = await supabase.functions.invoke('reminders', { body: { mode: 'test' } });
  if (error) throw error;
  return (data as { sent: number }).sent;
}

/** שולח התראת בדיקה. אם אין לאן לשלוח (ההרשמה פגה) – נרשמים מחדש ומנסים שוב */
export async function sendTestPush(): Promise<number> {
  const sent = await invokeTest();
  if (sent > 0) return sent;
  if (Notification.permission !== 'granted') return 0;
  await save(await freshSubscription());
  return invokeTest();
}

/** בדיקה מקומית: מציג התראה ישירות מהטלפון, בלי השרת – כדי לדעת אם הטלפון חוסם הצגה */
export async function localTestNotification(): Promise<void> {
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification('מעגל – בדיקה מקומית', {
    body: 'אם רואים את זה, הטלפון מציג התראות של מעגל.', tag: 'local-test', dir: 'rtl', lang: 'he',
    icon: `${import.meta.env.BASE_URL}icon-192.png`, badge: `${import.meta.env.BASE_URL}badge-96.png`,
  });
}

/** פרטים קצרים לאבחון */
export async function pushDiagnostics(): Promise<string> {
  const sub = await currentSubscription().catch(() => null);
  let host = 'אין';
  try { if (sub) host = new URL(sub.endpoint).host; } catch { /* */ }
  return `הרשאה: ${Notification.permission} · מסך הבית: ${isStandalone() ? 'כן' : 'לא'} · מכשיר רשום: ${host}`;
}
