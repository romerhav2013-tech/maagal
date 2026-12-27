-- =====================================================================
-- מעגל – כמה אנשים במעגל + סוג רישום חדש "לקחת"
-- חוץ מההורה אפשר להוסיף למעגל עוד אנשים (למשל "אמילי").
-- ברישום ביומן בוחרים על מי מדובר. person_id ריק = ההורה של המעגל.
-- מריצים אחרי 01_schema.sql ו-04_reminders.sql. בטוח להריץ שוב.
-- =====================================================================

create table if not exists public.care_people (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists care_people_circle on public.care_people (circle_id);
alter table public.care_people enable row level security;

drop trigger if exists guard on public.care_people;
create trigger guard before update on public.care_people for each row execute function public.guard_row();
drop trigger if exists set_creator on public.care_people;
create trigger set_creator before insert on public.care_people for each row execute function public.set_creator();

-- כל חבר רואה ומוסיף; שינוי שם ומחיקה – מי שהוסיף או מנהל
drop policy if exists people_select on public.care_people;
drop policy if exists people_insert on public.care_people;
drop policy if exists people_update on public.care_people;
drop policy if exists people_delete on public.care_people;
create policy people_select on public.care_people for select to authenticated using (public.is_member(circle_id));
create policy people_insert on public.care_people for insert to authenticated with check (public.is_member(circle_id));
create policy people_update on public.care_people for update to authenticated
  using (public.is_member(circle_id) and (created_by = auth.uid() or public.is_admin(circle_id)))
  with check (public.is_member(circle_id));
create policy people_delete on public.care_people for delete to authenticated
  using (public.is_member(circle_id) and (created_by = auth.uid() or public.is_admin(circle_id)));
revoke all on public.care_people from anon, authenticated;
grant select, insert, delete on public.care_people to authenticated;
grant update (name) on public.care_people to authenticated;

-- ביומן: על מי מדובר, וסוג חדש "לקחת"
alter table public.visits add column if not exists person_id uuid references public.care_people (id) on delete set null;
alter table public.visits drop constraint if exists visits_kind_check;
alter table public.visits add constraint visits_kind_check check (kind in ('visit', 'shift', 'take'));

-- אפשר לבחור רק אדם מאותו מעגל
create or replace function public.visits_person_check() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.person_id is not null and not exists (
    select 1 from public.care_people p where p.id = new.person_id and p.circle_id = new.circle_id) then
    raise exception 'האדם שנבחר לא שייך למעגל הזה';
  end if;
  return new;
end $$;
drop trigger if exists person_check on public.visits;
create trigger person_check before insert or update on public.visits
  for each row execute function public.visits_person_check();

-- יומן העדכונים: שומרים גם את שם האדם
create or replace function public.visits_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  pname text := (select p.name from public.care_people p where p.id = new.person_id);
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.circle_id, 'visit_planned',
      jsonb_build_object('id', new.id, 'user_id', new.user_id, 'date', new.visit_date, 'kind', new.kind, 'person', pname));
    if new.status = 'done' then
      perform public.log_activity(new.circle_id, 'visit_done',
        jsonb_build_object('id', new.id, 'user_id', new.user_id, 'date', new.visit_date,
                           'kind', new.kind, 'person', pname, 'note', left(new.note, 200)));
    end if;
  elsif new.status = 'done' and old.status <> 'done' then
    perform public.log_activity(new.circle_id, 'visit_done',
      jsonb_build_object('id', new.id, 'user_id', new.user_id, 'date', new.visit_date,
                         'kind', new.kind, 'person', pname, 'note', left(new.note, 200)));
  end if;
  return new;
end $$;

-- תזכורות: "לקחת את אמילי ב-17:00"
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
