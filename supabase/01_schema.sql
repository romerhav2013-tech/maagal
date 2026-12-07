-- =====================================================================
-- מעגל – סכמת מסד הנתונים
-- להריץ פעם אחת ב-Supabase: SQL Editor ← New query ← להדביק ← Run
-- =====================================================================
-- עקרון האבטחה: בכל טבלה מופעל Row Level Security (RLS).
-- משתמש רואה וכותב רק שורות של מעגלים שהוא חבר פעיל בהם.
-- יומן הפעילות והיסטוריית התרופות נכתבים רק ע"י טריגרים בצד השרת.
-- =====================================================================

-- ---------- פרופילים ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now()
);

-- יצירת פרופיל אוטומטית בהרשמה (השם מגיע מה-metadata של ההרשמה)
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
                  split_part(new.email, '@', 1), 'משתמש'), 40)
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- מעגלים וחברות ----------
create table public.circles (
  id uuid primary key default gen_random_uuid(),
  parent_name text not null check (char_length(parent_name) between 1 and 40),
  split_mode text not null default 'equal' check (split_mode in ('equal', 'custom')),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.circle_members (
  circle_id uuid not null references public.circles (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  share_pct numeric(5, 2) check (share_pct between 0 and 100),
  joined_at timestamptz not null default now(),
  left_at timestamptz,               -- חבר שהוסר נשאר ברשומות (למשל בחובות), אבל מאבד גישה
  primary key (circle_id, user_id)
);
create index on public.circle_members (user_id);

-- פונקציות עזר ל-RLS (security definer כדי למנוע רקורסיה במדיניות)
create function public.is_member(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.circle_members
    where circle_id = c and user_id = auth.uid() and left_at is null
  )
$$;

create function public.is_admin(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.circle_members
    where circle_id = c and user_id = auth.uid() and left_at is null and role = 'admin'
  )
$$;

-- האם u חבר פעיל במעגל c (לבדיקת שיוך: אחראי משימה, משלם וכו')
create function public.is_active_member_of(c uuid, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.circle_members
    where circle_id = c and user_id = u and left_at is null
  )
$$;

-- ---------- הזמנות ----------
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles (id) on delete cascade,
  token text not null unique
    default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  revoked boolean not null default false
);

-- ---------- לוח ביקורים ----------
create table public.visits (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  visit_date date not null,
  start_time time,
  end_time time,
  kind text not null default 'visit' check (kind in ('visit', 'shift')),
  status text not null default 'planned' check (status in ('planned', 'done')),
  note text check (char_length(note) <= 1000),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.visits (circle_id, visit_date);

-- ---------- תרופות ----------
create table public.medications (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  dosage text not null default '' check (char_length(dosage) <= 80),
  times text[] not null default '{}',
  instructions text not null default '' check (char_length(instructions) <= 300),
  active boolean not null default true,
  change_reason text,                -- שדה זמני: הסיבה לשינוי, נשמרת בהיסטוריה ומתאפסת
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.medications (circle_id);

create table public.medication_history (
  id bigint generated always as identity primary key,
  -- deferrable: ההיסטוריה נכתבת בטריגר BEFORE, עוד לפני שהתרופה עצמה נשמרה
  medication_id uuid not null references public.medications (id) on delete cascade deferrable initially deferred,
  circle_id uuid not null references public.circles (id) on delete cascade,
  action text not null check (action in ('created', 'updated', 'stopped', 'resumed')),
  changed_by uuid references public.profiles (id),
  changed_at timestamptz not null default now(),
  reason text,
  old_data jsonb,
  new_data jsonb
);
create index on public.medication_history (medication_id, changed_at desc);

-- ---------- ביקורים אצל רופאים ----------
create table public.doctor_visits (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles (id) on delete cascade,
  visit_date date not null,
  doctor_name text not null check (char_length(doctor_name) between 1 and 80),
  specialty text not null default '' check (char_length(specialty) <= 80),
  summary text not null default '' check (char_length(summary) <= 4000),
  follow_up text not null default '' check (char_length(follow_up) <= 2000),
  attachments text[] not null default '{}',   -- נתיבים ב-Storage: <circle_id>/<file>
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.doctor_visits (circle_id, visit_date desc);

-- ---------- הוצאות והחזרים ----------
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles (id) on delete cascade,
  paid_by uuid not null references public.profiles (id),
  amount numeric(10, 2) not null check (amount > 0 and amount < 1000000),
  description text not null check (char_length(description) between 1 and 120),
  expense_date date not null default current_date,
  shares jsonb not null default '{}',  -- {user_id: אחוז}, נקבע בשרת לפי הגדרות המעגל ברגע היצירה
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);
create index on public.expenses (circle_id, expense_date desc);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles (id) on delete cascade,
  from_user uuid not null references public.profiles (id),
  to_user uuid not null references public.profiles (id),
  amount numeric(10, 2) not null check (amount > 0 and amount < 1000000),
  settled_on date not null default current_date,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);
create index on public.settlements (circle_id);

-- ---------- משימות ----------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  notes text not null default '' check (char_length(notes) <= 1000),
  assignee uuid references public.profiles (id),
  due_date date,
  done_at timestamptz,
  done_by uuid references public.profiles (id),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);
create index on public.tasks (circle_id, done_at);

-- ---------- יומן פעילות (לפיד) ----------
create table public.activity (
  id bigint generated always as identity primary key,
  circle_id uuid not null references public.circles (id) on delete cascade,
  actor uuid references public.profiles (id),
  kind text not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.activity (circle_id, created_at desc);

-- =====================================================================
-- טריגרים
-- =====================================================================

-- אסור להעביר שורה ממעגל למעגל, ואסור לזייף את "מי יצר"
create function public.guard_row() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.circle_id <> old.circle_id then
    raise exception 'אי אפשר להעביר רשומה למעגל אחר';
  end if;
  if new.created_by <> old.created_by then
    raise exception 'אי אפשר לשנות את יוצר הרשומה';
  end if;
  return new;
end $$;

create trigger guard before update on public.visits for each row execute function public.guard_row();
create trigger guard before update on public.medications for each row execute function public.guard_row();
create trigger guard before update on public.doctor_visits for each row execute function public.guard_row();
create trigger guard before update on public.expenses for each row execute function public.guard_row();
create trigger guard before update on public.settlements for each row execute function public.guard_row();
create trigger guard before update on public.tasks for each row execute function public.guard_row();

-- בהוספה: created_by תמיד המשתמש המחובר
create function public.set_creator() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  return new;
end $$;

create trigger set_creator before insert on public.visits for each row execute function public.set_creator();
create trigger set_creator before insert on public.medications for each row execute function public.set_creator();
create trigger set_creator before insert on public.doctor_visits for each row execute function public.set_creator();
create trigger set_creator before insert on public.expenses for each row execute function public.set_creator();
create trigger set_creator before insert on public.settlements for each row execute function public.set_creator();
create trigger set_creator before insert on public.tasks for each row execute function public.set_creator();
create trigger set_creator before insert on public.invites for each row execute function public.set_creator();

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create trigger touch before update on public.visits for each row execute function public.touch_updated_at();
create trigger touch before update on public.doctor_visits for each row execute function public.touch_updated_at();

-- רישום ביומן הפעילות
create function public.log_activity(c uuid, k text, d jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.activity (circle_id, actor, kind, data) values (c, auth.uid(), k, d);
$$;
revoke execute on function public.log_activity(uuid, text, jsonb) from public, anon, authenticated;

-- ביקורים
create function public.visits_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.circle_id, 'visit_planned',
      jsonb_build_object('id', new.id, 'user_id', new.user_id, 'date', new.visit_date, 'kind', new.kind));
    if new.status = 'done' then
      perform public.log_activity(new.circle_id, 'visit_done',
        jsonb_build_object('id', new.id, 'user_id', new.user_id, 'date', new.visit_date,
                           'kind', new.kind, 'note', left(new.note, 200)));
    end if;
  elsif new.status = 'done' and old.status <> 'done' then
    perform public.log_activity(new.circle_id, 'visit_done',
      jsonb_build_object('id', new.id, 'user_id', new.user_id, 'date', new.visit_date,
                         'kind', new.kind, 'note', left(new.note, 200)));
  end if;
  return new;
end $$;
create trigger activity after insert or update on public.visits
  for each row execute function public.visits_activity();

-- תרופות: היסטוריה מלאה + חובת סיבה בכל שינוי
create function public.medications_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  act text;
  old_j jsonb;
  new_j jsonb;
begin
  new_j := jsonb_build_object('name', new.name, 'dosage', new.dosage, 'times', to_jsonb(new.times),
                              'instructions', new.instructions, 'active', new.active);
  if tg_op = 'INSERT' then
    act := 'created';
  else
    old_j := jsonb_build_object('name', old.name, 'dosage', old.dosage, 'times', to_jsonb(old.times),
                                'instructions', old.instructions, 'active', old.active);
    if old_j = new_j then
      new.change_reason := null;
      return new;                      -- אין שינוי מהותי – לא נרשם
    end if;
    if coalesce(trim(new.change_reason), '') = '' then
      raise exception 'יש לכתוב סיבה לשינוי בתרופה';
    end if;
    act := case
      when old.active and not new.active then 'stopped'
      when not old.active and new.active then 'resumed'
      else 'updated' end;
    new.updated_at := now();
  end if;

  insert into public.medication_history (medication_id, circle_id, action, changed_by, reason, old_data, new_data)
  values (new.id, new.circle_id, act, auth.uid(), nullif(trim(new.change_reason), ''), old_j, new_j);

  perform public.log_activity(new.circle_id, 'med_' || act,
    jsonb_build_object('id', new.id, 'name', new.name, 'reason', left(new.change_reason, 200)));

  new.change_reason := null;
  return new;
end $$;
-- BEFORE כדי שנוכל לאפס את change_reason; ה-id כבר קיים (default) בשלב זה
create trigger history before insert or update on public.medications
  for each row execute function public.medications_history();

-- ביקורי רופא
create function public.doctor_visits_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.log_activity(new.circle_id, 'doctor_visit',
    jsonb_build_object('id', new.id, 'doctor', new.doctor_name, 'date', new.visit_date));
  return new;
end $$;
create trigger activity after insert on public.doctor_visits
  for each row execute function public.doctor_visits_activity();

-- הוצאות: אחוזי החלוקה נקבעים בשרת לפי הגדרות המעגל ברגע היצירה
create function public.circle_current_shares(c uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  mode text;
  n int;
  total numeric;
  result jsonb;
begin
  select split_mode into mode from public.circles where id = c;
  select count(*), coalesce(sum(share_pct), 0) into n, total
    from public.circle_members where circle_id = c and left_at is null;
  if n = 0 then return '{}'; end if;
  if mode = 'custom' and total > 0 then
    select jsonb_object_agg(user_id::text, round(coalesce(share_pct, 0) * 100 / total, 4))
      into result from public.circle_members where circle_id = c and left_at is null;
  else
    select jsonb_object_agg(user_id::text, round(100.0 / n, 4))
      into result from public.circle_members where circle_id = c and left_at is null;
  end if;
  return result;
end $$;

create function public.expenses_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.shares := public.circle_current_shares(new.circle_id);
  else
    new.shares := old.shares;          -- החלוקה של הוצאה קיימת לא משתנה
  end if;
  return new;
end $$;
create trigger shares before insert or update on public.expenses
  for each row execute function public.expenses_before();

create function public.expenses_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.log_activity(new.circle_id, 'expense',
    jsonb_build_object('id', new.id, 'paid_by', new.paid_by, 'amount', new.amount, 'description', new.description));
  return new;
end $$;
create trigger activity after insert on public.expenses
  for each row execute function public.expenses_activity();

create function public.settlements_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.log_activity(new.circle_id, 'settlement',
    jsonb_build_object('id', new.id, 'from', new.from_user, 'to', new.to_user, 'amount', new.amount));
  return new;
end $$;
create trigger activity after insert on public.settlements
  for each row execute function public.settlements_activity();

-- משימות
create function public.tasks_before() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.done_at is not null and (tg_op = 'INSERT' or old.done_at is null) then
    new.done_by := auth.uid();
  elsif new.done_at is null then
    new.done_by := null;
  else
    new.done_by := old.done_by;
  end if;
  return new;
end $$;
create trigger done_by before insert or update on public.tasks
  for each row execute function public.tasks_before();

create function public.tasks_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.circle_id, 'task_created',
      jsonb_build_object('id', new.id, 'title', new.title, 'assignee', new.assignee, 'due', new.due_date));
  elsif new.done_at is not null and old.done_at is null then
    perform public.log_activity(new.circle_id, 'task_done',
      jsonb_build_object('id', new.id, 'title', new.title));
  end if;
  return new;
end $$;
create trigger activity after insert or update on public.tasks
  for each row execute function public.tasks_activity();

-- =====================================================================
-- פונקציות שהאפליקציה קוראת להן (RPC)
-- =====================================================================

-- יצירת מעגל: המשתמש המחובר הופך למנהל
create function public.create_circle(p_parent_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'נדרשת התחברות'; end if;
  insert into public.circles (parent_name, created_by)
    values (trim(p_parent_name), auth.uid()) returning id into cid;
  insert into public.circle_members (circle_id, user_id, role) values (cid, auth.uid(), 'admin');
  return cid;
end $$;

-- פרטי הזמנה לפני הצטרפות (רק מה שצריך להצגה)
create function public.invite_info(p_token text)
returns table (parent_name text, invited_by text, valid boolean, already_member boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'נדרשת התחברות'; end if;
  return query
    select c.parent_name, p.display_name,
           (not i.revoked and i.expires_at > now()),
           public.is_member(c.id)
    from public.invites i
    join public.circles c on c.id = i.circle_id
    join public.profiles p on p.id = i.created_by
    where i.token = p_token;
end $$;

-- הצטרפות למעגל בעזרת לינק הזמנה
create function public.accept_invite(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv public.invites;
begin
  if auth.uid() is null then raise exception 'נדרשת התחברות'; end if;
  select * into inv from public.invites where token = p_token;
  if inv.id is null or inv.revoked or inv.expires_at <= now() then
    raise exception 'ההזמנה לא בתוקף. אפשר לבקש לינק חדש ממנהל המעגל';
  end if;
  insert into public.circle_members (circle_id, user_id, role)
    values (inv.circle_id, auth.uid(), 'member')
  on conflict (circle_id, user_id) do update set left_at = null, joined_at = now()
    where public.circle_members.left_at is not null;
  if found then
    perform public.log_activity(inv.circle_id, 'member_joined', jsonb_build_object('user_id', auth.uid()));
  end if;
  return inv.circle_id;
end $$;

-- עדכון אחוזי השתתפות בהוצאות (מנהל בלבד, סכום 100)
create function public.set_split(p_circle uuid, p_mode text, p_shares jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare total numeric;
begin
  if not public.is_admin(p_circle) then raise exception 'רק מנהל המעגל יכול לשנות את החלוקה'; end if;
  if p_mode not in ('equal', 'custom') then raise exception 'שיטת חלוקה לא חוקית'; end if;
  if p_mode = 'custom' then
    select coalesce(sum(coalesce((p_shares ->> m.user_id::text)::numeric, 0)), 0) into total
      from public.circle_members m where m.circle_id = p_circle and m.left_at is null;
    if abs(total - 100) > 0.01 then raise exception 'סך האחוזים חייב להיות 100'; end if;
    update public.circle_members m
      set share_pct = (p_shares ->> m.user_id::text)::numeric
      where m.circle_id = p_circle and m.left_at is null;
  end if;
  update public.circles set split_mode = p_mode where id = p_circle;
end $$;

-- הסרת חבר / עזיבה. נשאר תמיד לפחות מנהל אחד.
create function public.remove_member(p_circle uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user <> auth.uid() and not public.is_admin(p_circle) then
    raise exception 'רק מנהל יכול להסיר חברים';
  end if;
  if not public.is_member(p_circle) then raise exception 'אין גישה'; end if;
  if exists (select 1 from public.circle_members where circle_id = p_circle and user_id = p_user and role = 'admin')
     and (select count(*) from public.circle_members
          where circle_id = p_circle and role = 'admin' and left_at is null) <= 1 then
    raise exception 'צריך למנות מנהל נוסף לפני כן';
  end if;
  update public.circle_members set left_at = now(), role = 'member'
    where circle_id = p_circle and user_id = p_user and left_at is null;
end $$;

-- מינוי / ביטול מנהל
create function public.set_member_role(p_circle uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin(p_circle) then raise exception 'רק מנהל יכול לשנות תפקידים'; end if;
  if p_role not in ('admin', 'member') then raise exception 'תפקיד לא חוקי'; end if;
  if p_role = 'member' and (select count(*) from public.circle_members
      where circle_id = p_circle and role = 'admin' and left_at is null) <= 1 then
    raise exception 'חייב להישאר לפחות מנהל אחד';
  end if;
  update public.circle_members set role = p_role
    where circle_id = p_circle and user_id = p_user and left_at is null;
end $$;

-- =====================================================================
-- הרשאות ברמת השורה (RLS)
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.circles enable row level security;
alter table public.circle_members enable row level security;
alter table public.invites enable row level security;
alter table public.visits enable row level security;
alter table public.medications enable row level security;
alter table public.medication_history enable row level security;
alter table public.doctor_visits enable row level security;
alter table public.expenses enable row level security;
alter table public.settlements enable row level security;
alter table public.tasks enable row level security;
alter table public.activity enable row level security;

-- גישה בסיסית למשתמשים מחוברים (ה-RLS שלמטה מצמצם אותה לשורות שלהם)
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- אין גישה בכלל למשתמשים לא מחוברים
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on function public.is_member(uuid), public.is_admin(uuid), public.is_active_member_of(uuid, uuid),
  public.create_circle(text), public.invite_info(text), public.accept_invite(text),
  public.set_split(uuid, text, jsonb), public.remove_member(uuid, uuid),
  public.set_member_role(uuid, uuid, text)
  to authenticated;
-- פונקציות הטריגרים לא נקראות ישירות
revoke execute on function public.circle_current_shares(uuid) from authenticated;

-- פרופילים: רואים את עצמך ואת מי שחולק איתך מעגל (כולל חברים שעזבו)
create policy "profiles_select" on public.profiles for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from public.circle_members m
    where m.user_id = profiles.id and public.is_member(m.circle_id)
  )
);
create policy "profiles_update" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- מעגלים: חברים רואים; מנהל משנה שם; יצירה רק דרך create_circle
create policy "circles_select" on public.circles for select to authenticated using (public.is_member(id));
create policy "circles_update" on public.circles for update to authenticated
  using (public.is_admin(id)) with check (public.is_admin(id));
create policy "circles_delete" on public.circles for delete to authenticated using (public.is_admin(id));
-- עמודות שמותר לעדכן ישירות
revoke update on public.circles from authenticated;
grant update (parent_name) on public.circles to authenticated;

-- חברות: רואים את חברי המעגלים שלך. שינויים רק דרך הפונקציות.
create policy "members_select" on public.circle_members for select to authenticated
  using (public.is_member(circle_id));
revoke insert, update, delete on public.circle_members from authenticated;

-- הזמנות: מנהלים בלבד
create policy "invites_select" on public.invites for select to authenticated using (public.is_admin(circle_id));
create policy "invites_insert" on public.invites for insert to authenticated with check (public.is_admin(circle_id));
create policy "invites_update" on public.invites for update to authenticated
  using (public.is_admin(circle_id)) with check (public.is_admin(circle_id));
revoke update on public.invites from authenticated;
grant update (revoked) on public.invites to authenticated;

-- ביקורים: כל חבר רואה ומוסיף (רק עבור חברי המעגל);
-- עריכה/מחיקה: מי שהביקור שלו, מי שיצר אותו, או מנהל
create policy "visits_select" on public.visits for select to authenticated using (public.is_member(circle_id));
create policy "visits_insert" on public.visits for insert to authenticated
  with check (public.is_member(circle_id) and public.is_active_member_of(circle_id, user_id));
create policy "visits_update" on public.visits for update to authenticated
  using (public.is_member(circle_id) and (user_id = auth.uid() or created_by = auth.uid() or public.is_admin(circle_id)))
  with check (public.is_member(circle_id) and public.is_active_member_of(circle_id, user_id));
create policy "visits_delete" on public.visits for delete to authenticated
  using (public.is_member(circle_id) and (user_id = auth.uid() or created_by = auth.uid() or public.is_admin(circle_id)));

-- תרופות: מידע משותף – כל חבר מוסיף ומעדכן (כל שינוי נרשם בהיסטוריה). מחיקה – מנהל בלבד.
create policy "meds_select" on public.medications for select to authenticated using (public.is_member(circle_id));
create policy "meds_insert" on public.medications for insert to authenticated with check (public.is_member(circle_id));
create policy "meds_update" on public.medications for update to authenticated
  using (public.is_member(circle_id)) with check (public.is_member(circle_id));
create policy "meds_delete" on public.medications for delete to authenticated using (public.is_admin(circle_id));

-- היסטוריית תרופות: קריאה בלבד
create policy "med_history_select" on public.medication_history for select to authenticated
  using (public.is_member(circle_id));
revoke insert, update, delete on public.medication_history from authenticated;

-- ביקורי רופא
create policy "doctor_select" on public.doctor_visits for select to authenticated using (public.is_member(circle_id));
create policy "doctor_insert" on public.doctor_visits for insert to authenticated with check (public.is_member(circle_id));
create policy "doctor_update" on public.doctor_visits for update to authenticated
  using (public.is_member(circle_id) and (created_by = auth.uid() or public.is_admin(circle_id)))
  with check (public.is_member(circle_id));
create policy "doctor_delete" on public.doctor_visits for delete to authenticated
  using (public.is_member(circle_id) and (created_by = auth.uid() or public.is_admin(circle_id)));

-- הוצאות: המשלם חייב להיות חבר; עריכה – מי שיצר, המשלם או מנהל
create policy "expenses_select" on public.expenses for select to authenticated using (public.is_member(circle_id));
create policy "expenses_insert" on public.expenses for insert to authenticated
  with check (public.is_member(circle_id) and public.is_active_member_of(circle_id, paid_by));
create policy "expenses_update" on public.expenses for update to authenticated
  using (public.is_member(circle_id) and (created_by = auth.uid() or paid_by = auth.uid() or public.is_admin(circle_id)))
  with check (public.is_member(circle_id) and public.is_active_member_of(circle_id, paid_by));
create policy "expenses_delete" on public.expenses for delete to authenticated
  using (public.is_member(circle_id) and (created_by = auth.uid() or paid_by = auth.uid() or public.is_admin(circle_id)));

-- החזרים: רושם רק מי שמשתתף בהעברה
create policy "settlements_select" on public.settlements for select to authenticated using (public.is_member(circle_id));
create policy "settlements_insert" on public.settlements for insert to authenticated
  with check (public.is_member(circle_id) and (from_user = auth.uid() or to_user = auth.uid())
              and exists (select 1 from public.circle_members m where m.circle_id = settlements.circle_id and m.user_id = from_user)
              and exists (select 1 from public.circle_members m where m.circle_id = settlements.circle_id and m.user_id = to_user));
create policy "settlements_delete" on public.settlements for delete to authenticated
  using (public.is_member(circle_id) and (created_by = auth.uid() or public.is_admin(circle_id)));
revoke update on public.settlements from authenticated;

-- משימות: כל חבר מוסיף, מעדכן ומסמן "בוצע"; מחיקה – מי שיצר או מנהל
create policy "tasks_select" on public.tasks for select to authenticated using (public.is_member(circle_id));
create policy "tasks_insert" on public.tasks for insert to authenticated
  with check (public.is_member(circle_id) and (assignee is null or public.is_active_member_of(circle_id, assignee)));
create policy "tasks_update" on public.tasks for update to authenticated
  using (public.is_member(circle_id))
  with check (public.is_member(circle_id) and (assignee is null or public.is_active_member_of(circle_id, assignee)));
create policy "tasks_delete" on public.tasks for delete to authenticated
  using (public.is_member(circle_id) and (created_by = auth.uid() or public.is_admin(circle_id)));

-- יומן פעילות: קריאה בלבד
create policy "activity_select" on public.activity for select to authenticated using (public.is_member(circle_id));
revoke insert, update, delete on public.activity from authenticated;

-- =====================================================================
-- אחסון תמונות (הפניות, מרשמים) – תיקייה פרטית לכל מעגל
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- מחלץ את מזהה המעגל מתחילת הנתיב בבטחה
create function public.path_circle(p text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return split_part(p, '/', 1)::uuid;
exception when others then
  return null;
end $$;
grant execute on function public.path_circle(text) to authenticated;

create policy "attachments_select" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.is_member(public.path_circle(name)));
create policy "attachments_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and public.is_member(public.path_circle(name)));
create policy "attachments_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and public.is_member(public.path_circle(name)));
