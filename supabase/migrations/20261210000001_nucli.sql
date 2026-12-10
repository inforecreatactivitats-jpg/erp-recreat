-- ERP Recrea't · Fase 1: nucli
-- Usuaris i rols, escoles, activitats, monitors, alumnes, inscripcions i assistència.

create extension if not exists pgcrypto;

-- ─────────────────────────────────────────────────────────────
-- Perfils d'usuari (un per compte de Supabase Auth)
-- role: admin (tot), coordinador (permisos per mòdul), monitor (només passar llista de les seves activitats)
-- permissions: {"escoles":"read","activitats":"write",...}  valors: none | read | write
-- school_ids: null = totes les escoles; si té valors, el coordinador només veu aquestes escoles
-- ─────────────────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'coordinador' check (role in ('admin','coordinador','monitor')),
  permissions jsonb not null default '{}'::jsonb,
  school_ids uuid[],
  monitor_id uuid,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  town text,
  zone text,
  contact_name text,
  contact_email text,
  contact_phone text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.monitors (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text,
  phone text,
  dni text,
  birth_date date,
  address text,
  iban text,
  ss_number text,
  zone text,
  status text not null default 'actiu' check (status in ('actiu','baixa','pendent')),
  notes text,
  created_at timestamptz not null default now()
);
create unique index monitors_email_key on public.monitors (lower(email)) where email is not null and email <> '';

alter table public.profiles
  add constraint profiles_monitor_fk foreign key (monitor_id) references public.monitors(id) on delete set null;

-- weekdays: 1 = dilluns … 7 = diumenge (ISO)
create table public.activities (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  name text not null,
  kind text not null default 'extraescolar' check (kind in ('extraescolar','acollida','migdia','casal','altres')),
  course text not null default '2026-27',
  weekdays int[] not null default '{}',
  start_time time,
  end_time time,
  schedule_text text,
  groups text,
  start_date date default '2026-10-01',
  end_date date default '2027-05-31',
  price_month numeric(10,2),
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.activities (school_id);

create table public.activity_monitors (
  activity_id uuid not null references public.activities(id) on delete cascade,
  monitor_id uuid not null references public.monitors(id) on delete cascade,
  role text not null default 'titular' check (role in ('titular','suport','substitut')),
  primary key (activity_id, monitor_id)
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  first_name text not null,
  last_name text,
  grade text,
  guardian_name text,
  phones text,
  email text,
  allergies text,
  notes text,
  created_at timestamptz not null default now()
);
create index on public.students (school_id);

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  weekdays int[],               -- null = tots els dies de l'activitat
  start_date date not null default current_date,
  end_date date,                -- data de baixa
  notes text,
  created_at timestamptz not null default now(),
  unique (activity_id, student_id)
);

-- Dies sense activitat (festius, vacances). school_id null = tots
create table public.closures (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  school_id uuid references public.schools(id) on delete cascade,
  description text
);

-- Una sessió = un dia concret d'una activitat en què s'ha passat llista (o s'ha anul·lat)
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete cascade,
  date date not null,
  monitor_id uuid references public.monitors(id) on delete set null,
  taken_by uuid references auth.users(id) on delete set null,
  taken_at timestamptz not null default now(),
  cancelled boolean not null default false,
  notes text,
  unique (activity_id, date)
);

-- status: P = present, F = falta, J = falta justificada
create table public.attendance (
  session_id uuid not null references public.sessions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  status text not null check (status in ('P','F','J')),
  note text,
  primary key (session_id, student_id)
);

-- ─────────────────────────────────────────────────────────────
-- Funcions d'ajuda per als permisos (security definer per evitar recursió RLS)
-- ─────────────────────────────────────────────────────────────
create or replace function public.my_profile() returns public.profiles
language sql stable security definer set search_path = public as $$
  select * from public.profiles where id = auth.uid() and active
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid() and active), false)
$$;

-- can('alumnes','read') → admin sempre; coordinador segons permissions
create or replace function public.can(module text, level text default 'read') returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when p.role = 'admin' then true
      when p.role = 'coordinador' then
        case coalesce(p.permissions->>module, 'none')
          when 'write' then true
          when 'read' then level = 'read'
          else false end
      else false end
    from public.profiles p where p.id = auth.uid() and p.active
  ), false)
$$;

create or replace function public.school_allowed(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select p.role = 'admin' or p.school_ids is null or sid = any(p.school_ids)
    from public.profiles p where p.id = auth.uid() and p.active
  ), false)
$$;

create or replace function public.my_monitor_id() returns uuid
language sql stable security definer set search_path = public as $$
  select monitor_id from public.profiles where id = auth.uid() and active and role = 'monitor'
$$;

create or replace function public.monitor_has_activity(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.activity_monitors am
    where am.activity_id = aid and am.monitor_id = public.my_monitor_id()
  )
$$;

create or replace function public.activity_school(aid uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select school_id from public.activities where id = aid
$$;

create or replace function public.session_activity(sid uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select activity_id from public.sessions where id = sid
$$;

-- ─────────────────────────────────────────────────────────────
-- Alta automàtica de perfil en crear un usuari d'Auth.
-- El primer usuari que es registra és admin; la resta, coordinador sense permisos.
-- ─────────────────────────────────────────────────────────────
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_role text := coalesce(new.raw_user_meta_data->>'role', 'coordinador');
  v_monitor uuid;
begin
  if not exists (select 1 from public.profiles) then
    v_role := 'admin';
  end if;
  if v_role not in ('admin','coordinador','monitor') then v_role := 'coordinador'; end if;
  select id into v_monitor from public.monitors where lower(email) = lower(new.email) limit 1;
  insert into public.profiles (id, email, full_name, role, monitor_id)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), v_role, v_monitor);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Un usuari no admin no pot canviar el seu propi rol ni permisos
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and auth.uid() is not null then
    if new.role is distinct from old.role or new.permissions is distinct from old.permissions
       or new.school_ids is distinct from old.school_ids or new.active is distinct from old.active
       or new.monitor_id is distinct from old.monitor_id then
      raise exception 'Només un administrador pot canviar rols i permisos';
    end if;
  end if;
  return new;
end $$;
create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile();

-- ─────────────────────────────────────────────────────────────
-- RLS
-- ─────────────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.schools enable row level security;
alter table public.monitors enable row level security;
alter table public.activities enable row level security;
alter table public.activity_monitors enable row level security;
alter table public.students enable row level security;
alter table public.enrollments enable row level security;
alter table public.closures enable row level security;
alter table public.sessions enable row level security;
alter table public.attendance enable row level security;

-- profiles
create policy profiles_self_read on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profiles_self_update on public.profiles for update using (id = auth.uid() or public.is_admin());
create policy profiles_admin_all on public.profiles for all using (public.is_admin()) with check (public.is_admin());

-- schools
create policy schools_read on public.schools for select using (
  (public.can('escoles','read') or public.can('activitats','read') or public.can('assistencia','read') or public.can('alumnes','read'))
  and public.school_allowed(id)
  or exists (select 1 from public.activities a where a.school_id = schools.id and public.monitor_has_activity(a.id))
);
create policy schools_write on public.schools for all
  using (public.can('escoles','write') and public.school_allowed(id))
  with check (public.can('escoles','write') and public.school_allowed(id));

-- monitors
create policy monitors_read on public.monitors for select using (
  public.can('monitors','read') or id = public.my_monitor_id()
);
create policy monitors_write on public.monitors for all
  using (public.can('monitors','write')) with check (public.can('monitors','write'));

-- activities
create policy activities_read on public.activities for select using (
  ((public.can('activitats','read') or public.can('assistencia','read')) and public.school_allowed(school_id))
  or public.monitor_has_activity(id)
);
create policy activities_write on public.activities for all
  using (public.can('activitats','write') and public.school_allowed(school_id))
  with check (public.can('activitats','write') and public.school_allowed(school_id));

-- activity_monitors
create policy am_read on public.activity_monitors for select using (
  ((public.can('activitats','read') or public.can('monitors','read')) and public.school_allowed(public.activity_school(activity_id)))
  or monitor_id = public.my_monitor_id()
);
create policy am_write on public.activity_monitors for all
  using (public.can('activitats','write') and public.school_allowed(public.activity_school(activity_id)))
  with check (public.can('activitats','write') and public.school_allowed(public.activity_school(activity_id)));

-- students
create policy students_read on public.students for select using (
  ((public.can('alumnes','read') or public.can('assistencia','read')) and public.school_allowed(school_id))
  or exists (select 1 from public.enrollments e where e.student_id = students.id and public.monitor_has_activity(e.activity_id))
);
create policy students_write on public.students for all
  using (public.can('alumnes','write') and public.school_allowed(school_id))
  with check (public.can('alumnes','write') and public.school_allowed(school_id));

-- enrollments
create policy enr_read on public.enrollments for select using (
  ((public.can('alumnes','read') or public.can('assistencia','read')) and public.school_allowed(public.activity_school(activity_id)))
  or public.monitor_has_activity(activity_id)
);
create policy enr_write on public.enrollments for all
  using (public.can('alumnes','write') and public.school_allowed(public.activity_school(activity_id)))
  with check (public.can('alumnes','write') and public.school_allowed(public.activity_school(activity_id)));

-- closures
create policy closures_read on public.closures for select using (auth.uid() is not null);
create policy closures_write on public.closures for all
  using (public.can('activitats','write')) with check (public.can('activitats','write'));

-- sessions (els monitors poden crear i editar les sessions de les seves activitats)
create policy sessions_read on public.sessions for select using (
  (public.can('assistencia','read') and public.school_allowed(public.activity_school(activity_id)))
  or public.monitor_has_activity(activity_id)
);
create policy sessions_write on public.sessions for all
  using ((public.can('assistencia','write') and public.school_allowed(public.activity_school(activity_id)))
         or public.monitor_has_activity(activity_id))
  with check ((public.can('assistencia','write') and public.school_allowed(public.activity_school(activity_id)))
         or public.monitor_has_activity(activity_id));

-- attendance
create policy att_read on public.attendance for select using (
  (public.can('assistencia','read') and public.school_allowed(public.activity_school(public.session_activity(session_id))))
  or public.monitor_has_activity(public.session_activity(session_id))
);
create policy att_write on public.attendance for all
  using ((public.can('assistencia','write') and public.school_allowed(public.activity_school(public.session_activity(session_id))))
         or public.monitor_has_activity(public.session_activity(session_id)))
  with check ((public.can('assistencia','write') and public.school_allowed(public.activity_school(public.session_activity(session_id))))
         or public.monitor_has_activity(public.session_activity(session_id)));

-- ─────────────────────────────────────────────────────────────
-- Avisos: dies en què tocava activitat i no s'ha passat llista
-- ─────────────────────────────────────────────────────────────
create or replace function public.pending_attendance(p_from date, p_to date)
returns table (activity_id uuid, activity_name text, school_name text, date date, monitors text)
language sql stable security invoker set search_path = public as $$
  select a.id, a.name, s.name, d::date,
         (select string_agg(m.full_name, ', ') from public.activity_monitors am join public.monitors m on m.id = am.monitor_id where am.activity_id = a.id)
  from public.activities a
  join public.schools s on s.id = a.school_id
  cross join generate_series(p_from, least(p_to, current_date), interval '1 day') d
  where a.active
    and extract(isodow from d)::int = any(a.weekdays)
    and (a.start_date is null or d::date >= a.start_date)
    and (a.end_date is null or d::date <= a.end_date)
    and not exists (select 1 from public.sessions se where se.activity_id = a.id and se.date = d::date)
    and not exists (select 1 from public.closures c where c.date = d::date and (c.school_id is null or c.school_id = a.school_id))
  order by d desc, s.name, a.name
$$;

-- Alumnes amb faltes seguides (les N darreres sessions totes F)
create or replace function public.repeated_absences(p_min int default 3)
returns table (student_id uuid, student_name text, activity_id uuid, activity_name text, school_name text, consecutive int, last_date date)
language sql stable security invoker set search_path = public as $$
  with ranked as (
    select at.student_id, se.activity_id, se.date, at.status,
           row_number() over (partition by at.student_id, se.activity_id order by se.date desc) rn
    from public.attendance at join public.sessions se on se.id = at.session_id
    where not se.cancelled
  ), streak as (
    select r.student_id, r.activity_id,
           count(*) filter (where r.rn < coalesce((select min(r2.rn) from ranked r2 where r2.student_id = r.student_id and r2.activity_id = r.activity_id and r2.status <> 'F'), 999999)) as n,
           max(r.date) as last_date
    from ranked r group by r.student_id, r.activity_id
  )
  select st.student_id, trim(s.first_name || ' ' || coalesce(s.last_name,'')), a.id, a.name, sc.name, st.n::int, st.last_date
  from streak st
  join public.students s on s.id = st.student_id
  join public.activities a on a.id = st.activity_id
  join public.schools sc on sc.id = a.school_id
  join public.enrollments e on e.activity_id = a.id and e.student_id = s.id and (e.end_date is null or e.end_date >= current_date)
  where st.n >= p_min
  order by st.n desc
$$;

grant execute on function public.pending_attendance(date, date) to authenticated;
grant execute on function public.repeated_absences(int) to authenticated;
