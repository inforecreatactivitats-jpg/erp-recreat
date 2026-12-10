-- ERP Recrea't · Fases 2-4: importació, treballadors, coordinació i tresoreria

-- ── Camps nous en taules existents ───────────────────────────
alter table public.students add column if not exists afa_member boolean;
alter table public.students add column if not exists leaves_alone boolean;

alter table public.activities add column if not exists price_day numeric(10,2);

alter table public.enrollments add column if not exists billing_mode text not null default 'mensual'
  check (billing_mode in ('mensual','esporadic','gratuit'));
alter table public.enrollments add column if not exists price_override numeric(10,2);

alter table public.monitors add column if not exists hourly_rate numeric(10,2);
alter table public.monitors add column if not exists pay_mode text default 'nomina'
  check (pay_mode in ('nomina','autonom','altres'));
alter table public.monitors add column if not exists start_date date;

alter table public.activity_monitors add column if not exists hourly_rate numeric(10,2);

alter table public.schools add column if not exists billing_type text default 'gir_families'
  check (billing_type in ('gir_families','factura','altres'));
alter table public.schools add column if not exists billing_mode text default 'mes_vencut';
alter table public.schools add column if not exists vat_rate numeric(5,2) default 0;

-- ── Treballadors: documents ──────────────────────────────────
create table public.monitor_documents (
  id uuid primary key default gen_random_uuid(),
  monitor_id uuid not null references public.monitors(id) on delete cascade,
  kind text not null default 'altres' check (kind in ('contracte','normativa','dades_personals','delictes_sexuals','titulacio','proteccio_dades','altres')),
  title text not null,
  file_path text,
  signed boolean not null default false,
  signed_at date,
  expires_at date,
  notes text,
  created_at timestamptz not null default now()
);
create index on public.monitor_documents (monitor_id);

-- ── Visites i avaluacions ────────────────────────────────────
-- scores: {"puntualitat":9,"iniciativa":8,...} (0-10)
create table public.visits (
  id uuid primary key default gen_random_uuid(),
  monitor_id uuid not null references public.monitors(id) on delete cascade,
  activity_id uuid references public.activities(id) on delete set null,
  visitor_id uuid references public.profiles(id) on delete set null,
  date date not null default current_date,
  status text not null default 'feta' check (status in ('programada','feta','cancel·lada')),
  scores jsonb not null default '{}'::jsonb,
  strengths text,
  improvements text,
  notes text,
  created_at timestamptz not null default now()
);
create index on public.visits (monitor_id);

-- ── Tasques de coordinació ───────────────────────────────────
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  category text default 'altres',
  assigned_to uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  school_id uuid references public.schools(id) on delete set null,
  due_date date,
  status text not null default 'pendent' check (status in ('pendent','en_curs','feta')),
  done_at date,
  hours numeric(6,2),
  created_at timestamptz not null default now()
);
create index on public.tasks (assigned_to, status);

-- ── Substitucions i despeses de monitors ─────────────────────
create table public.substitutions (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete cascade,
  date date not null,
  absent_monitor_id uuid references public.monitors(id) on delete set null,
  substitute_monitor_id uuid not null references public.monitors(id) on delete cascade,
  hours numeric(6,2),
  hourly_rate numeric(10,2),
  reason text,
  notes text,
  created_at timestamptz not null default now()
);
create index on public.substitutions (date);

create table public.monitor_expenses (
  id uuid primary key default gen_random_uuid(),
  monitor_id uuid not null references public.monitors(id) on delete cascade,
  date date not null default current_date,
  kind text not null default 'tiquet' check (kind in ('tiquet','km','hores_extra','altres')),
  km numeric(8,2),
  amount numeric(10,2) not null default 0,
  description text,
  created_at timestamptz not null default now()
);

-- ── Tresoreria ───────────────────────────────────────────────
-- Cobraments per escola/entitat i mes (Control de cobraments)
create table public.school_charges (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  month date not null,               -- primer dia del mes
  billing_type text not null default 'gir_families',
  amount numeric(12,2) not null default 0,   -- total IVA inclòs
  vat_rate numeric(5,2) not null default 0,
  paid boolean not null default false,
  paid_date date,
  invoice_ref text,
  notes text,
  created_at timestamptz not null default now(),
  unique (school_id, month)
);

-- Registre d'impagats
create table public.unpaid (
  id uuid primary key default gen_random_uuid(),
  registered_at date not null default current_date,
  student_id uuid references public.students(id) on delete set null,
  student_name text not null,
  phone text,
  school_id uuid references public.schools(id) on delete set null,
  activity_id uuid references public.activities(id) on delete set null,
  period text,
  concept text default 'Quota mensual',
  payment_method text default 'Domiciliació bancària',
  reason text default 'Rebut retornat',
  amount_due numeric(10,2) not null default 0,
  return_fees numeric(10,2) not null default 0,
  amount_paid numeric(10,2) not null default 0,
  status text not null default 'pendent' check (status in ('pendent','avisat','pagat','incobrable')),
  notice1_at date,
  notice2_at date,
  paid_at date,
  notes text,
  created_at timestamptz not null default now()
);

-- Despeses de material (a sincronitzar amb Holded)
create table public.material_expenses (
  id uuid primary key default gen_random_uuid(),
  date date not null default current_date,
  activity_id uuid references public.activities(id) on delete set null,
  school_id uuid references public.schools(id) on delete set null,
  supplier text,
  description text not null,
  amount numeric(10,2) not null default 0,   -- total IVA inclòs
  vat_rate numeric(5,2) not null default 21,
  invoice_ref text,
  holded_id text,
  notes text,
  created_at timestamptz not null default now()
);

-- ── RLS ──────────────────────────────────────────────────────
alter table public.monitor_documents enable row level security;
alter table public.visits enable row level security;
alter table public.tasks enable row level security;
alter table public.substitutions enable row level security;
alter table public.monitor_expenses enable row level security;
alter table public.school_charges enable row level security;
alter table public.unpaid enable row level security;
alter table public.material_expenses enable row level security;

create policy docs_read on public.monitor_documents for select using (public.can('monitors','read') or monitor_id = public.my_monitor_id());
create policy docs_write on public.monitor_documents for all using (public.can('monitors','write')) with check (public.can('monitors','write'));

create policy visits_read on public.visits for select using (public.can('visites','read'));
create policy visits_write on public.visits for all using (public.can('visites','write')) with check (public.can('visites','write'));

create policy tasks_read on public.tasks for select using (public.can('tasques','read') or assigned_to = auth.uid() or created_by = auth.uid());
create policy tasks_insert on public.tasks for insert with check (public.can('tasques','write') or (auth.uid() is not null and coalesce(assigned_to, auth.uid()) = auth.uid() and public.my_monitor_id() is null));
create policy tasks_update on public.tasks for update using (public.can('tasques','write') or assigned_to = auth.uid() or created_by = auth.uid());
create policy tasks_delete on public.tasks for delete using (public.can('tasques','write') or created_by = auth.uid());

create policy subs_read on public.substitutions for select using (public.can('nomines','read') or public.can('activitats','read'));
create policy subs_write on public.substitutions for all using (public.can('nomines','write') or public.can('activitats','write')) with check (public.can('nomines','write') or public.can('activitats','write'));

create policy mexp_read on public.monitor_expenses for select using (public.can('nomines','read'));
create policy mexp_write on public.monitor_expenses for all using (public.can('nomines','write')) with check (public.can('nomines','write'));

create policy charges_read on public.school_charges for select using (public.can('tresoreria','read'));
create policy charges_write on public.school_charges for all using (public.can('tresoreria','write')) with check (public.can('tresoreria','write'));

create policy unpaid_read on public.unpaid for select using (public.can('tresoreria','read'));
create policy unpaid_write on public.unpaid for all using (public.can('tresoreria','write')) with check (public.can('tresoreria','write'));

create policy material_read on public.material_expenses for select using (public.can('tresoreria','read'));
create policy material_write on public.material_expenses for all using (public.can('tresoreria','write')) with check (public.can('tresoreria','write'));

-- Documents a Storage (bucket privat). Ruta: <monitor_id>/<fitxer>
insert into storage.buckets (id, name, public) values ('documents', 'documents', false) on conflict (id) do nothing;
create policy docs_storage_read on storage.objects for select using (
  bucket_id = 'documents' and (public.can('monitors','read') or (storage.foldername(name))[1] = public.my_monitor_id()::text)
);
create policy docs_storage_write on storage.objects for insert with check (bucket_id = 'documents' and public.can('monitors','write'));
create policy docs_storage_update on storage.objects for update using (bucket_id = 'documents' and public.can('monitors','write'));
create policy docs_storage_delete on storage.objects for delete using (bucket_id = 'documents' and public.can('monitors','write'));

-- ── Càlculs ──────────────────────────────────────────────────
-- Dies programats d'una activitat dins un mes (exclou festius i sessions anul·lades)
create or replace function public.activity_days(p_activity uuid, p_from date, p_to date)
returns setof date language sql stable security invoker set search_path = public as $$
  select d::date from public.activities a
  cross join generate_series(p_from, p_to, interval '1 day') d
  where a.id = p_activity
    and extract(isodow from d)::int = any(a.weekdays)
    and (a.start_date is null or d::date >= a.start_date)
    and (a.end_date is null or d::date <= a.end_date)
    and not exists (select 1 from public.closures c where c.date = d::date and (c.school_id is null or c.school_id = a.school_id))
    and not exists (select 1 from public.sessions s where s.activity_id = a.id and s.date = d::date and s.cancelled)
$$;

-- Nòmina estimada per monitor i mes
create or replace function public.payroll(p_month date)
returns table (monitor_id uuid, monitor_name text, pay_mode text, regular_hours numeric, regular_amount numeric,
               subst_hours numeric, subst_amount numeric, expenses numeric, total numeric, detail jsonb)
language sql stable security invoker set search_path = public as $$
  with bounds as (select date_trunc('month', p_month)::date f, (date_trunc('month', p_month) + interval '1 month - 1 day')::date t),
  reg as (
    select am.monitor_id, a.id activity_id, a.name, sc.name school,
           coalesce(extract(epoch from (a.end_time - a.start_time)) / 3600, 0)::numeric dur,
           coalesce(am.hourly_rate, m.hourly_rate, 0) rate,
           (select count(*) from public.activity_days(a.id, b.f, b.t) d
              where not exists (select 1 from public.substitutions su where su.activity_id = a.id and su.date = d and su.absent_monitor_id = am.monitor_id)) days
    from public.activity_monitors am
    join public.activities a on a.id = am.activity_id and a.active
    join public.schools sc on sc.id = a.school_id
    join public.monitors m on m.id = am.monitor_id
    cross join bounds b
    where am.role in ('titular','suport')
  ),
  sub as (
    select su.substitute_monitor_id monitor_id,
           sum(coalesce(su.hours, extract(epoch from (a.end_time - a.start_time)) / 3600, 0)) hours,
           sum(coalesce(su.hours, extract(epoch from (a.end_time - a.start_time)) / 3600, 0) * coalesce(su.hourly_rate, m.hourly_rate, 0)) amount
    from public.substitutions su join public.activities a on a.id = su.activity_id join public.monitors m on m.id = su.substitute_monitor_id, bounds b
    where su.date between b.f and b.t group by 1
  ),
  exp as (
    select e.monitor_id, sum(e.amount) amount from public.monitor_expenses e, bounds b where e.date between b.f and b.t group by 1
  ),
  regsum as (
    select monitor_id, sum(days * dur) hours, sum(days * dur * rate) amount,
           jsonb_agg(jsonb_build_object('activitat', name, 'escola', school, 'dies', days, 'hores', round(days * dur, 2), 'preu', rate, 'import', round(days * dur * rate, 2)) order by school, name) detail
    from reg group by monitor_id
  )
  select m.id, m.full_name, m.pay_mode,
         round(coalesce(r.hours, 0), 2), round(coalesce(r.amount, 0), 2),
         round(coalesce(s.hours, 0), 2), round(coalesce(s.amount, 0), 2),
         round(coalesce(e.amount, 0), 2),
         round(coalesce(r.amount, 0) + coalesce(s.amount, 0) + coalesce(e.amount, 0), 2),
         coalesce(r.detail, '[]'::jsonb)
  from public.monitors m
  left join regsum r on r.monitor_id = m.id
  left join sub s on s.monitor_id = m.id
  left join exp e on e.monitor_id = m.id
  where r.monitor_id is not null or s.monitor_id is not null or e.monitor_id is not null
  order by m.full_name
$$;

-- Imports a girar per alumne i mes (quotes mensuals i acollides esporàdiques)
create or replace function public.billing_amounts(p_month date)
returns table (enrollment_id uuid, student_id uuid, student_name text, grade text, phones text, school_name text,
               activity_id uuid, activity_name text, kind text, billing_mode text, days_attended int, unit_price numeric, amount numeric)
language sql stable security invoker set search_path = public as $$
  with b as (select date_trunc('month', p_month)::date f, (date_trunc('month', p_month) + interval '1 month - 1 day')::date t)
  select e.id, s.id, trim(coalesce(s.last_name,'') || ', ' || s.first_name), s.grade, s.phones, sc.name,
         a.id, a.name, a.kind, e.billing_mode,
         (select count(*) from public.attendance at join public.sessions se on se.id = at.session_id
           where se.activity_id = a.id and at.student_id = s.id and at.status = 'P' and se.date between b.f and b.t)::int,
         case e.billing_mode when 'esporadic' then coalesce(e.price_override, a.price_day) when 'gratuit' then 0 else coalesce(e.price_override, a.price_month) end,
         case e.billing_mode
           when 'gratuit' then 0
           when 'esporadic' then coalesce(e.price_override, a.price_day, 0) *
             (select count(*) from public.attendance at join public.sessions se on se.id = at.session_id
               where se.activity_id = a.id and at.student_id = s.id and at.status = 'P' and se.date between b.f and b.t)
           else coalesce(e.price_override, a.price_month, 0) end
  from public.enrollments e
  join public.students s on s.id = e.student_id
  join public.activities a on a.id = e.activity_id
  join public.schools sc on sc.id = a.school_id
  cross join b
  where e.start_date <= b.t and (e.end_date is null or e.end_date >= b.f)
  order by sc.name, a.name, s.last_name, s.first_name
$$;

revoke execute on function public.activity_days(uuid,date,date), public.payroll(date), public.billing_amounts(date) from public, anon;
grant execute on function public.activity_days(uuid,date,date), public.payroll(date), public.billing_amounts(date) to authenticated;

-- Llista bàsica de l'equip (per assignar tasques i visites) sense exposar permisos
create or replace function public.staff_list()
returns table (id uuid, full_name text, email text, role text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.email, p.role from public.profiles p
  where p.active and p.role in ('admin','coordinador') and auth.uid() is not null
    and exists (select 1 from public.profiles me where me.id = auth.uid() and me.active and me.role <> 'monitor')
  order by p.full_name
$$;
revoke execute on function public.staff_list() from public, anon;
grant execute on function public.staff_list() to authenticated;
