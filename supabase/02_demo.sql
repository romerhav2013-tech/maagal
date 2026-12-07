-- =====================================================================
-- מעגל – נתוני דמו (לא חובה)
-- מעגל לדוגמה "אמא רחל" עם 3 אחים. התאריכים יחסיים להיום.
-- כניסה:  dana@example.com / yossi@example.com / michal@example.com
-- סיסמה:  Demo1234!
-- להסרה לפני שימוש אמיתי: 03_remove_demo.sql
-- =====================================================================

create or replace function pg_temp.demo_user(uid uuid, mail text, name text) returns void
language plpgsql as $$
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', mail,
          extensions.crypt('Demo1234!', extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}', jsonb_build_object('display_name', name),
          now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text,
          jsonb_build_object('sub', uid::text, 'email', mail, 'email_verified', true),
          'email', now(), now(), now());
end $$;

-- פועל בשם משתמש מסוים (כדי שהטריגרים ירשמו מי עשה מה)
create or replace function pg_temp.act_as(uid uuid) returns void
language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, false);
$$;

do $$
declare
  dana   uuid := 'd0000000-0000-4000-8000-000000000001';
  yossi  uuid := 'd0000000-0000-4000-8000-000000000002';
  michal uuid := 'd0000000-0000-4000-8000-000000000003';
  c      uuid := 'c0000000-0000-4000-8000-000000000001';
  m_thy  uuid := gen_random_uuid();
  m_met  uuid := gen_random_uuid();
  m_aml  uuid := gen_random_uuid();
  m_vit  uuid := gen_random_uuid();
  m_asp  uuid := gen_random_uuid();
  t      date := current_date;
begin
  perform pg_temp.demo_user(dana, 'dana@example.com', 'דנה');
  perform pg_temp.demo_user(yossi, 'yossi@example.com', 'יוסי');
  perform pg_temp.demo_user(michal, 'michal@example.com', 'מיכל');

  insert into public.circles (id, parent_name, split_mode, created_by, created_at)
    values (c, 'אמא רחל', 'custom', dana, now() - interval '40 days');
  insert into public.circle_members (circle_id, user_id, role, share_pct, joined_at) values
    (c, dana,   'admin',  40, now() - interval '40 days'),
    (c, yossi,  'member', 30, now() - interval '39 days'),
    (c, michal, 'member', 30, now() - interval '38 days');

  -- ביקורים: שבועיים אחורה ושבוע קדימה
  perform pg_temp.act_as(dana);
  insert into public.visits (circle_id, user_id, visit_date, start_time, end_time, kind, status, note) values
    (c, dana,   t - 13, '17:00', '19:00', 'visit', 'done', 'אמא במצב רוח טוב, הלכנו לטיול קצר בשכונה.'),
    (c, dana,   t - 10, '17:30', '19:30', 'visit', 'done', 'חסר חלב ולחם – קניתי.'),
    (c, dana,   t - 6,  '18:00', '20:00', 'visit', 'done', 'התלוננה על כאב בברך. כדאי לשאול את הרופאה.'),
    (c, dana,   t - 3,  '17:00', '19:00', 'visit', 'done', 'סידרתי את קופסת התרופות לשבוע.'),
    (c, dana,   t,      '17:00', '19:00', 'visit', 'planned', null),
    (c, dana,   t + 4,  '17:00', '19:00', 'visit', 'planned', null);
  perform pg_temp.act_as(yossi);
  insert into public.visits (circle_id, user_id, visit_date, start_time, end_time, kind, status, note) values
    (c, yossi,  t - 12, '20:00', '08:00', 'shift', 'done', 'לילה שקט, התעוררה פעם אחת.'),
    (c, yossi,  t - 5,  '10:00', '12:00', 'visit', 'done', 'הבאתי את הנכדים, היא מאוד שמחה.'),
    (c, yossi,  t + 1,  '20:00', '08:00', 'shift', 'planned', null),
    (c, yossi,  t + 6,  '10:00', '12:00', 'visit', 'planned', null);
  perform pg_temp.act_as(michal);
  insert into public.visits (circle_id, user_id, visit_date, start_time, end_time, kind, status, note) values
    (c, michal, t - 11, '12:00', '14:00', 'visit', 'done', 'אכלנו צהריים יחד. אוכלת פחות מהרגיל.'),
    (c, michal, t - 8,  '20:00', '08:00', 'shift', 'done', null),
    (c, michal, t - 2,  '12:00', '14:00', 'visit', 'done', 'נראית עייפה. מדדתי לחץ דם – תקין.'),
    (c, michal, t + 2,  '12:00', '14:00', 'visit', 'planned', null),
    (c, michal, t + 3,  '20:00', '08:00', 'shift', 'planned', null);

  -- תרופות + היסטוריית שינויים
  perform pg_temp.act_as(dana);
  insert into public.medications (id, circle_id, name, dosage, times, instructions, change_reason) values
    (m_thy, c, 'אלטרוקסין', '50 מק״ג', '{07:00}', 'על קיבה ריקה, חצי שעה לפני האוכל', 'מהרשימה של קופת החולים'),
    (m_met, c, 'מטפורמין', '500 מ״ג', '{08:00,20:00}', 'עם האוכל', 'מהרשימה של קופת החולים'),
    (m_aml, c, 'אמלודיפין', '5 מ״ג', '{08:00}', '', 'מהרשימה של קופת החולים'),
    (m_asp, c, 'אספירין', '100 מ״ג', '{08:00}', 'אחרי ארוחת בוקר', 'מהרשימה של קופת החולים');
  perform pg_temp.act_as(michal);
  update public.medications set dosage = '850 מ״ג', change_reason = 'ד״ר כהן העלתה מינון – סוכר בצום גבוה'
    where id = m_met;
  perform pg_temp.act_as(yossi);
  update public.medications set active = false, change_reason = 'הקרדיולוג הורה להפסיק לפני הניתוח בעין'
    where id = m_asp;
  insert into public.medications (id, circle_id, name, dosage, times, instructions, change_reason) values
    (m_vit, c, 'ויטמין D', '1000 יחב״ל', '{12:00}', 'עם ארוחת צהריים', 'המלצה של ד״ר כהן');

  -- תאריכים אמינים להיסטוריה
  update public.medication_history set changed_at = now() - interval '40 days' where circle_id = c and action = 'created' and medication_id <> m_vit;
  update public.medication_history set changed_at = now() - interval '9 days'  where medication_id = m_met and action = 'updated';
  update public.medication_history set changed_at = now() - interval '4 days'  where medication_id = m_asp and action = 'stopped';
  update public.medication_history set changed_at = now() - interval '9 days'  where medication_id = m_vit;

  -- ביקורים אצל רופאים
  perform pg_temp.act_as(michal);
  insert into public.doctor_visits (circle_id, visit_date, doctor_name, specialty, summary, follow_up) values
    (c, t - 9, 'ד״ר נועה כהן', 'רופאת משפחה',
     'סוכר בצום 160. לחץ דם תקין. התלוננה על עייפות.',
     'להעלות מטפורמין ל-850. בדיקת דם חוזרת בעוד חודש. להתחיל ויטמין D.');
  perform pg_temp.act_as(yossi);
  insert into public.doctor_visits (circle_id, visit_date, doctor_name, specialty, summary, follow_up) values
    (c, t - 4, 'ד״ר אבי לוי', 'קרדיולוג',
     'אק״ג תקין. אין מניעה לניתוח קטרקט.',
     'להפסיק אספירין שבוע לפני הניתוח. ביקורת בעוד חצי שנה.');
  perform pg_temp.act_as(dana);
  insert into public.doctor_visits (circle_id, visit_date, doctor_name, specialty, summary, follow_up) values
    (c, t + 2, 'ד״ר שירה מזרחי', 'רופאת עיניים', 'תור לבדיקה לפני ניתוח קטרקט.', '');

  -- הוצאות והחזר
  perform pg_temp.act_as(dana);
  insert into public.expenses (circle_id, paid_by, amount, description, expense_date) values
    (c, dana, 340, 'תרופות לחודש', t - 12),
    (c, dana, 180, 'קניות בסופר', t - 10),
    (c, dana, 1200, 'מטפלת – חצי חודש', t - 1);
  perform pg_temp.act_as(yossi);
  insert into public.expenses (circle_id, paid_by, amount, description, expense_date) values
    (c, yossi, 450, 'מונית לבית חולים והחזרה', t - 4);
  perform pg_temp.act_as(michal);
  insert into public.expenses (circle_id, paid_by, amount, description, expense_date) values
    (c, michal, 95, 'קניות בסופר', t - 2),
    (c, michal, 260, 'מכשיר למדידת לחץ דם', t - 7);
  perform pg_temp.act_as(yossi);
  insert into public.settlements (circle_id, from_user, to_user, amount, settled_on) values
    (c, yossi, dana, 150, t - 3);

  -- משימות
  perform pg_temp.act_as(dana);
  insert into public.tasks (circle_id, title, notes, assignee, due_date) values
    (c, 'לחדש מרשם לאלטרוקסין', 'דרך האתר של הקופה', michal, t + 1),
    (c, 'לקבוע בדיקת דם חוזרת', 'בעוד חודש מהביקור אצל ד״ר כהן', yossi, t + 20),
    (c, 'להזמין מעקה לאמבטיה', '', null, t - 1),
    (c, 'לברר על הסעה לניתוח העיניים', '', dana, t + 5);
  insert into public.tasks (circle_id, title, assignee, due_date, done_at) values
    (c, 'לקנות קופסת תרופות שבועית', dana, t - 6, now() - interval '5 days'),
    (c, 'לשלם חשבון חשמל', dana, t - 9, now() - interval '9 days');
  perform pg_temp.act_as(yossi);
  insert into public.tasks (circle_id, title, assignee, due_date, done_at) values
    (c, 'להחליף נורה במסדרון', yossi, t - 4, now() - interval '4 days');
  perform pg_temp.act_as(michal);
  insert into public.tasks (circle_id, title, assignee, due_date, done_at) values
    (c, 'להוריד את אמא לבדיקת לחץ דם', michal, t - 2, now() - interval '2 days');

  -- יומן פעילות עם זמנים אמינים (במקום "עכשיו" לכל הרשומות)
  update public.activity a set created_at = coalesce(
      case
        when a.kind in ('visit_done') then ((a.data ->> 'date')::date + time '20:00')::timestamptz
        when a.kind = 'visit_planned' then least(((a.data ->> 'date')::date - 2 + time '09:00')::timestamptz, now() - interval '1 hour')
        when a.kind = 'doctor_visit' then least(((a.data ->> 'date')::date + time '15:00')::timestamptz, now() - interval '2 hours')
        when a.kind = 'expense' then (select (e.expense_date + time '13:00')::timestamptz from public.expenses e where e.id = (a.data ->> 'id')::uuid)
        when a.kind = 'settlement' then (t - 3 + time '21:00')::timestamptz
        when a.kind like 'med_%' then (select max(h.changed_at) from public.medication_history h where h.medication_id = (a.data ->> 'id')::uuid)
        when a.kind = 'task_done' then (select k.done_at from public.tasks k where k.id = (a.data ->> 'id')::uuid)
        when a.kind = 'task_created' then now() - interval '12 days'
      end, a.created_at)
    where a.circle_id = c;
  delete from public.activity where circle_id = c and created_at > now();
  -- בפיד הדמו לא צריך את רישומי התכנון של ביקורים שכבר עברו
  delete from public.activity where circle_id = c and kind = 'visit_planned' and (data ->> 'date')::date < t;
end $$;

select set_config('request.jwt.claims', '', false);
