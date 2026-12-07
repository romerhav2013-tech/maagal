-- =====================================================================
-- מעגל – תזכורות לטלפון (Web Push)
-- מריצים אחרי 01_schema.sql. בטוח להריץ שוב.
-- =====================================================================

-- שעה לתור אצל רופא (לא חובה)
alter table public.doctor_visits add column if not exists visit_time time;

-- מכשירים שנרשמו להתראות. כל משתמש רואה ומוחק רק את שלו.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000 and endpoint like 'https://%'),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_own_select on public.push_subscriptions;
drop policy if exists push_own_delete on public.push_subscriptions;
create policy push_own_select on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy push_own_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;

-- שמירת מכשיר: אם המכשיר היה רשום קודם על משתמש אחר (טלפון משותף) – הוא עובר למשתמש המחובר
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth);
end $$;
revoke all on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

-- מה להזכיר לכל משתמש ביום מסוים, לפי מעגל
create or replace function public.reminder_digest(p_day date, p_include_tasks boolean)
returns table (user_id uuid, circle_id uuid, parent_name text, items jsonb)
language sql stable security definer set search_path = public as $$
  with m as (
    select cm.user_id, cm.circle_id, c.parent_name
    from public.circle_members cm join public.circles c on c.id = cm.circle_id
    where cm.left_at is null and exists (select 1 from public.push_subscriptions s where s.user_id = cm.user_id)
  ), it as (
    select m.user_id, m.circle_id, m.parent_name, 1 as ord, v.start_time as t,
           (case v.kind when 'shift' then 'תורנות שלך' else 'ביקור שלך' end)
             || coalesce(' ב-' || to_char(v.start_time, 'HH24:MI'), '') as txt
      from m join public.visits v on v.circle_id = m.circle_id and v.user_id = m.user_id
     where v.visit_date = p_day and v.status = 'planned'
    union all
    select m.user_id, m.circle_id, m.parent_name, 2, d.visit_time,
           'תור ל' || d.doctor_name || coalesce(' ב-' || to_char(d.visit_time, 'HH24:MI'), '')
      from m join public.doctor_visits d on d.circle_id = m.circle_id
     where d.visit_date = p_day
    union all
    select m.user_id, m.circle_id, m.parent_name, 3, null, 'משימה: ' || k.title
      from m join public.tasks k on k.circle_id = m.circle_id
     where p_include_tasks and k.due_date = p_day and k.done_at is null
       and (k.assignee = m.user_id or k.assignee is null)
  )
  select it.user_id, it.circle_id, it.parent_name, jsonb_agg(it.txt order by it.t nulls last, it.ord)
    from it group by it.user_id, it.circle_id, it.parent_name;
$$;
revoke all on function public.reminder_digest(date, boolean) from public, anon, authenticated;
grant execute on function public.reminder_digest(date, boolean) to service_role;

-- ---------------------------------------------------------------------
-- תזמון: כל שעה קוראים לפונקציה reminders (היא מחליטה אם עכשיו 08:00 או 20:00 בישראל).
-- לפני ההרצה: להחליף את PROJECT_REF בכתובת הפרויקט ואת CRON_SECRET בסוד שהוגדר לפונקציה.
-- ---------------------------------------------------------------------
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net;
-- select vault.create_secret('CRON_SECRET', 'maagal_cron_secret');
-- select cron.schedule('maagal-reminders', '0 * * * *', $$
--   select net.http_post(
--     url := 'https://PROJECT_REF.supabase.co/functions/v1/reminders',
--     headers := jsonb_build_object('Content-Type', 'application/json',
--       'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'maagal_cron_secret')),
--     body := '{}'::jsonb);
-- $$);
