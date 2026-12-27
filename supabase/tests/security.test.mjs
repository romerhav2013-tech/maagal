// בדיקות אבטחה מקצה לקצה מול Supabase מקומי (Auth + PostgREST + Storage),
// דרך אותה ספרייה שהאפליקציה משתמשת בה. דורש סביבה מקומית עם 01_schema.sql ו-02_demo.sql.
// הרצה: node --test supabase/tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { signKey } from '../../scripts/local-gateway.mjs';

const URL = process.env.SUPABASE_URL || 'http://localhost:54321';
const ANON = process.env.SUPABASE_ANON_KEY || signKey('anon');
const DEMO_CIRCLE = 'c0000000-0000-4000-8000-000000000001';
const DANA = 'd0000000-0000-4000-8000-000000000001';
const YOSSI = 'd0000000-0000-4000-8000-000000000002';
const TABLES = ['circles', 'circle_members', 'invites', 'visits', 'medications', 'medication_history',
  'doctor_visits', 'expenses', 'settlements', 'tasks', 'activity'];

const client = () => createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
async function login(email, password = 'Demo1234!') {
  const c = client();
  const { error } = await c.auth.signInWithPassword({ email, password });
  assert.ifError(error);
  return c;
}
async function newUser(name) {
  const c = client();
  const email = `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@test.local`;
  const { data, error } = await c.auth.signUp({ email, password: 'Secret-pass-123', options: { data: { display_name: name } } });
  assert.ifError(error);
  return { c, id: data.user.id };
}
const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');

test('משתמש דמו נכנס ורואה את המעגל שלו', async () => {
  const dana = await login('dana@example.com');
  const { data } = await dana.from('circles').select('*');
  assert.equal(data.length, 1);
  assert.equal(data[0].parent_name, 'אמא רחל');
  const { data: visits } = await dana.from('visits').select('id');
  assert.ok(visits.length >= 10);
});

test('משתמש לא מחובר לא רואה כלום', async () => {
  const anon = client();
  for (const t of TABLES.concat('profiles')) {
    const { data, error } = await anon.from(t).select('*');
    assert.ok(error || data.length === 0, `anon read ${t}`);
  }
  const { error } = await anon.rpc('create_circle', { p_parent_name: 'x' });
  assert.ok(error, 'anon create_circle');
});

test('משתמש זר לא רואה ולא כותב לנתונים של מעגל שהוא לא חבר בו', async () => {
  const { c: out, id } = await newUser('זר');
  for (const t of TABLES) {
    const { data } = await out.from(t).select('*');
    assert.equal(data.length, 0, `outsider sees ${t}`);
  }
  const { data: profs } = await out.from('profiles').select('*');
  assert.deepEqual(profs.map((p) => p.id), [id]);

  const ins = await out.from('visits').insert({ circle_id: DEMO_CIRCLE, user_id: id, visit_date: '2026-01-01' });
  assert.ok(ins.error, 'insert visit into foreign circle');
  const ins2 = await out.from('expenses').insert({ circle_id: DEMO_CIRCLE, paid_by: id, amount: 5, description: 'x' });
  assert.ok(ins2.error, 'insert expense into foreign circle');
  const ins3 = await out.from('circle_members').insert({ circle_id: DEMO_CIRCLE, user_id: id, role: 'admin' });
  assert.ok(ins3.error, 'self-insert membership');
  const up = await out.from('medications').update({ dosage: 'hacked', change_reason: 'x' }).eq('circle_id', DEMO_CIRCLE).select();
  assert.equal(up.data?.length ?? 0, 0, 'update foreign meds');
  const del = await out.from('tasks').delete().eq('circle_id', DEMO_CIRCLE).select();
  assert.equal(del.data?.length ?? 0, 0, 'delete foreign tasks');
  const inv = await out.from('invites').insert({ circle_id: DEMO_CIRCLE }).select();
  assert.ok(inv.error, 'create invite for foreign circle');
  const acc = await out.rpc('accept_invite', { p_token: 'not-a-real-token' });
  assert.ok(acc.error, 'accept bad token');
  const split = await out.rpc('set_split', { p_circle: DEMO_CIRCLE, p_mode: 'equal', p_shares: {} });
  assert.ok(split.error, 'set_split foreign');
  const rm = await out.rpc('remove_member', { p_circle: DEMO_CIRCLE, p_user: DANA });
  assert.ok(rm.error, 'remove member foreign');
  const act = await out.from('activity').insert({ circle_id: DEMO_CIRCLE, kind: 'x' });
  assert.ok(act.error, 'insert activity');
});

test('הזמנה: מנהל יוצר, משתמש חדש מצטרף ורק אז מקבל גישה', async () => {
  const dana = await login('dana@example.com');
  const { data: inv, error } = await dana.from('invites').insert({ circle_id: DEMO_CIRCLE }).select().single();
  assert.ifError(error);
  assert.ok(inv.token.length >= 32);

  const { c: sib, id } = await newUser('אח חדש');
  const { data: info } = await sib.rpc('invite_info', { p_token: inv.token });
  assert.equal(info[0].parent_name, 'אמא רחל');
  assert.equal(info[0].valid, true);
  assert.equal(info[0].already_member, false);
  const { data: cid, error: e2 } = await sib.rpc('accept_invite', { p_token: inv.token });
  assert.ifError(e2);
  assert.equal(cid, DEMO_CIRCLE);
  const { data: meds } = await sib.from('medications').select('*');
  assert.ok(meds.length >= 4);

  // חבר רגיל לא יכול ליצור הזמנות, לשנות חלוקה או להסיר אחרים
  assert.ok((await sib.from('invites').insert({ circle_id: DEMO_CIRCLE }).select()).error);
  assert.ok((await sib.rpc('set_split', { p_circle: DEMO_CIRCLE, p_mode: 'equal', p_shares: {} })).error);
  assert.ok((await sib.rpc('remove_member', { p_circle: DEMO_CIRCLE, p_user: YOSSI })).error);
  assert.ok((await sib.rpc('set_member_role', { p_circle: DEMO_CIRCLE, p_user: id, p_role: 'admin' })).error);
  const up = await sib.from('circle_members').update({ role: 'admin' }).eq('user_id', id).select();
  assert.ok(up.error || up.data.length === 0, 'self-promote');
  const { data: invites } = await sib.from('invites').select('*');
  assert.equal(invites.length, 0, 'member sees invite tokens');

  // ביטול הזמנה
  await dana.from('invites').update({ revoked: true }).eq('id', inv.id);
  const { c: late } = await newUser('מאחר');
  assert.ok((await late.rpc('accept_invite', { p_token: inv.token })).error, 'revoked invite works');

  // הסרה: מאבד גישה, אבל השם נשאר גלוי לאחרים
  await dana.rpc('remove_member', { p_circle: DEMO_CIRCLE, p_user: id });
  const { data: after } = await sib.from('medications').select('*');
  assert.equal(after.length, 0, 'removed member still sees data');
  const { data: p } = await dana.from('profiles').select('*').eq('id', id);
  assert.equal(p.length, 1);
});

test('תרופות: שינוי בלי סיבה נחסם, עם סיבה נשמר בהיסטוריה', async () => {
  const yossi = await login('yossi@example.com');
  const { data: med } = await yossi.from('medications').select('*').eq('name', 'אמלודיפין').single();
  const bad = await yossi.from('medications').update({ dosage: '10 מ״ג' }).eq('id', med.id);
  assert.ok(bad.error, 'update without reason');
  const good = await yossi.from('medications').update({ dosage: '10 מ״ג', change_reason: 'בדיקה' }).eq('id', med.id).select().single();
  assert.ifError(good.error);
  assert.equal(good.data.change_reason, null);
  const { data: hist } = await yossi.from('medication_history').select('*').eq('medication_id', med.id).order('changed_at');
  const last = hist.at(-1);
  assert.equal(last.action, 'updated');
  assert.equal(last.reason, 'בדיקה');
  assert.equal(last.changed_by, YOSSI);
  assert.equal(last.old_data.dosage, '5 מ״ג');
  // אי אפשר לערוך או למחוק היסטוריה
  await yossi.from('medication_history').update({ reason: 'x' }).eq('id', last.id);
  const { data: still } = await yossi.from('medication_history').select('reason').eq('id', last.id).single();
  assert.equal(still.reason, 'בדיקה');
  const del = await yossi.from('medication_history').delete().eq('id', last.id).select();
  assert.ok(del.error || del.data.length === 0);
  // מחזירים
  await yossi.from('medications').update({ dosage: '5 מ״ג', change_reason: 'החזרה אחרי בדיקה' }).eq('id', med.id);
});

test('הוצאות: החלוקה והיוצר נקבעים בשרת', async () => {
  const yossi = await login('yossi@example.com');
  const { data, error } = await yossi.from('expenses').insert({
    circle_id: DEMO_CIRCLE, paid_by: YOSSI, amount: 10, description: 'בדיקה',
    shares: { [YOSSI]: 0, [DANA]: 100 }, created_by: DANA,
  }).select().single();
  assert.ifError(error);
  assert.equal(data.created_by, YOSSI);
  assert.equal(Number(data.shares[YOSSI]), 30);
  assert.equal(Number(data.shares[DANA]), 40);
  // לא אפשר לשנות את החלוקה בעדכון
  const up = await yossi.from('expenses').update({ shares: { [DANA]: 100 } }).eq('id', data.id).select().single();
  assert.equal(Number(up.data.shares[DANA]), 40);
  // החזר: רק מי שמשתתף בו יכול לרשום
  const mich = await login('michal@example.com');
  const st = await mich.from('settlements').insert({ circle_id: DEMO_CIRCLE, from_user: YOSSI, to_user: DANA, amount: 1 });
  assert.ok(st.error, 'third party records settlement');
  await yossi.from('expenses').delete().eq('id', data.id);
});

test('אי אפשר להעביר רשומה למעגל אחר', async () => {
  const yossi = await login('yossi@example.com');
  const { data: own } = await yossi.rpc('create_circle', { p_parent_name: 'אבא' });
  const { data: task } = await yossi.from('tasks').select('*').eq('circle_id', DEMO_CIRCLE).limit(1).single();
  const mv = await yossi.from('tasks').update({ circle_id: own }).eq('id', task.id);
  assert.ok(mv.error, 'moved row');
  await yossi.from('circles').delete().eq('id', own);
});

test('משימות: "בוצע על ידי" נקבע בשרת', async () => {
  const mich = await login('michal@example.com');
  const { data: t } = await mich.from('tasks').insert({ circle_id: DEMO_CIRCLE, title: 'בדיקה' }).select().single();
  const { data: done } = await mich.from('tasks').update({ done_at: new Date().toISOString(), done_by: DANA }).eq('id', t.id).select().single();
  assert.notEqual(done.done_by, DANA);
  await mich.from('tasks').delete().eq('id', t.id);
});

test('המנהל האחרון לא יכול לעזוב', async () => {
  const dana = await login('dana@example.com');
  const { error } = await dana.rpc('remove_member', { p_circle: DEMO_CIRCLE, p_user: DANA });
  assert.ok(error);
});

test('תמונות: רק חברי המעגל מעלים וצופים', async () => {
  const mich = await login('michal@example.com');
  const path = `${DEMO_CIRCLE}/test-${Date.now()}.png`;
  const up = await mich.storage.from('attachments').upload(path, pngBytes, { contentType: 'image/png' });
  assert.ifError(up.error);
  const { data: signed, error: se } = await mich.storage.from('attachments').createSignedUrl(path, 60);
  assert.ifError(se);
  assert.ok(signed.signedUrl);

  const { c: out, id } = await newUser('זר2');
  const r = await out.storage.from('attachments').download(path);
  assert.ok(r.error, 'outsider downloads');
  const s2 = await out.storage.from('attachments').createSignedUrl(path, 60);
  assert.ok(s2.error, 'outsider signs url');
  const up2 = await out.storage.from('attachments').upload(`${DEMO_CIRCLE}/evil.png`, pngBytes, { contentType: 'image/png' });
  assert.ok(up2.error, 'outsider uploads');
  const up3 = await out.storage.from('attachments').upload(`${id}/x.png`, pngBytes, { contentType: 'image/png' });
  assert.ok(up3.error, 'upload outside circle folder');
  const anon = await client().storage.from('attachments').download(path);
  assert.ok(anon.error, 'anon downloads');
  await mich.storage.from('attachments').remove([path]);
});

test('התראות: כל אחד רואה ומוחק רק את המכשירים שלו, ואי אפשר לקרוא את רשימת התזכורות', async () => {
  const { c: a, id: aid } = await newUser('מכשיר1');
  const { c: b } = await newUser('מכשיר2');
  const endpoint = `https://updates.push.services.mozilla.com/wpush/v2/test-${Date.now()}`;
  const s = await a.rpc('save_push_subscription', { p_endpoint: endpoint, p_p256dh: 'BKey', p_auth: 'auth' });
  assert.ifError(s.error);
  const mine = await a.from('push_subscriptions').select('user_id, endpoint');
  assert.deepEqual(mine.data, [{ user_id: aid, endpoint }]);
  const theirs = await b.from('push_subscriptions').select('*');
  assert.deepEqual(theirs.data, [], 'other user sees nothing');
  await b.from('push_subscriptions').delete().eq('endpoint', endpoint);
  assert.equal((await a.from('push_subscriptions').select('id')).data.length, 1, 'other user cannot delete');
  const direct = await b.from('push_subscriptions').insert({ endpoint: endpoint + 'x', p256dh: 'k', auth: 'a' });
  assert.ok(direct.error, 'direct insert blocked');
  const bad = await a.rpc('save_push_subscription', { p_endpoint: 'http://evil.local/x', p_p256dh: 'k', p_auth: 'a' });
  assert.ok(bad.error, 'non-https endpoint rejected');
  const anon = await client().rpc('save_push_subscription', { p_endpoint: endpoint + 'y', p_p256dh: 'k', p_auth: 'a' });
  assert.ok(anon.error, 'anon cannot register');
  const dig = await a.rpc('reminder_digest', { p_day: '2026-01-01', p_include_tasks: true });
  assert.ok(dig.error, 'digest is server-only');
  await a.from('push_subscriptions').delete().eq('endpoint', endpoint);
  assert.equal((await a.from('push_subscriptions').select('id')).data.length, 0, 'owner deletes');
});

test('אנשים במעגל: רק חברי המעגל רואים, ואי אפשר לשייך אדם ממעגל אחר', async () => {
  const { c: a, id: aid } = await newUser('הורה1');
  const { c: b, id: bid } = await newUser('זר3');
  const { data: ca, error: e1 } = await a.rpc('create_circle', { p_parent_name: 'סבתא' });
  assert.ifError(e1);
  const { data: cb } = await b.rpc('create_circle', { p_parent_name: 'סבא' });
  const { data: emily, error: e2 } = await a.from('care_people').insert({ circle_id: ca, name: 'אמילי' }).select().single();
  assert.ifError(e2);
  assert.equal(emily.created_by, aid);
  assert.deepEqual((await b.from('care_people').select('*')).data, [], 'outsider sees nothing');
  assert.deepEqual((await client().from('care_people').select('*')).data ?? [], [], 'anon sees nothing');
  const bad = await b.from('care_people').insert({ circle_id: ca, name: 'פולש' });
  assert.ok(bad.error, 'outsider cannot add to circle');
  const ok = await a.from('visits').insert({ circle_id: ca, user_id: aid, visit_date: '2026-12-30', kind: 'take', person_id: emily.id });
  assert.ifError(ok.error);
  const cross = await b.from('visits').insert({ circle_id: cb, user_id: bid, visit_date: '2026-12-30', kind: 'take', person_id: emily.id });
  assert.ok(cross.error, 'person from another circle rejected');
  const del = await b.from('care_people').delete().eq('id', emily.id);
  assert.equal((await a.from('care_people').select('id')).data.length, 1, 'outsider cannot delete');
  const badKind = await a.from('visits').insert({ circle_id: ca, user_id: aid, visit_date: '2026-12-30', kind: 'party' });
  assert.ok(badKind.error, 'unknown kind rejected');
  void del;
});
