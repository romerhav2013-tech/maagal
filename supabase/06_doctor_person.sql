-- =====================================================================
-- מעגל – תור לרופא עבור אדם מסוים במעגל (למשל תור של אמילי)
-- מריצים אחרי 05_people.sql. בטוח להריץ שוב.
-- =====================================================================

alter table public.doctor_visits add column if not exists person_id uuid references public.care_people (id) on delete set null;

-- אפשר לבחור רק אדם מאותו מעגל (אותה פונקציה של היומן)
drop trigger if exists person_check on public.doctor_visits;
create trigger person_check before insert or update on public.doctor_visits
  for each row execute function public.visits_person_check();

-- תזכורות: "תור של אמילי לד״ר כהן ב-10:30"
create or replace function public.reminder_digest(p_day date, p_include_tasks boolean)
returns table (user_id uuid, circle_id uuid, parent_name text, items jsonb)
language sql stable security definer set search_path = public as $$
  with m as (
    select cm.user_id, cm.circle_id, c.parent_name
    from public.circle_members cm join public.circles c on c.id = cm.circle_id
    where cm.left_at is null and exists (select 1 from public.push_subscriptions s where s.user_id = cm.user_id)
  ), it as (
    select m.user_id, m.circle_id, m.parent_name, 1 as ord, v.start_time as t,
           (case v.kind
              when 'take' then 'לקחת את ' || coalesce(p.name, m.parent_name)
              when 'shift' then 'תורנות שלך' || coalesce(' עם ' || p.name, '')
              else 'ביקור שלך' || coalesce(' אצל ' || p.name, '') end)
             || coalesce(' ב-' || to_char(v.start_time, 'HH24:MI'), '') as txt
      from m join public.visits v on v.circle_id = m.circle_id and v.user_id = m.user_id
      left join public.care_people p on p.id = v.person_id
     where v.visit_date = p_day and v.status = 'planned'
    union all
    select m.user_id, m.circle_id, m.parent_name, 2, d.visit_time,
           coalesce('תור של ' || p.name || ' ל', 'תור ל') || d.doctor_name
             || coalesce(' ב-' || to_char(d.visit_time, 'HH24:MI'), '')
      from m join public.doctor_visits d on d.circle_id = m.circle_id
      left join public.care_people p on p.id = d.person_id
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
