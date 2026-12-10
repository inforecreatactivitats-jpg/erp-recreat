-- El rol mai es pren de les metadades de registre (les controla qui es registra).
-- El primer usuari és admin; la resta, coordinador sense permisos fins que l'admin els en doni.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_role text := 'coordinador';
  v_monitor uuid;
begin
  if not exists (select 1 from public.profiles) then
    v_role := 'admin';
  end if;
  select id into v_monitor from public.monitors where lower(email) = lower(new.email) limit 1;
  insert into public.profiles (id, email, full_name, role, monitor_id)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), v_role, v_monitor);
  return new;
end $$;
