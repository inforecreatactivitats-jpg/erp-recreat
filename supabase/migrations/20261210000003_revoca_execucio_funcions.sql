revoke execute on function public.my_profile(), public.is_admin(), public.can(text,text), public.school_allowed(uuid),
  public.my_monitor_id(), public.monitor_has_activity(uuid), public.activity_school(uuid), public.session_activity(uuid),
  public.handle_new_user(), public.protect_profile(), public.pending_attendance(date,date), public.repeated_absences(int)
  from public, anon;
revoke execute on function public.handle_new_user(), public.protect_profile(), public.my_profile() from authenticated;
grant execute on function public.is_admin(), public.can(text,text), public.school_allowed(uuid), public.my_monitor_id(),
  public.monitor_has_activity(uuid), public.activity_school(uuid), public.session_activity(uuid),
  public.pending_attendance(date,date), public.repeated_absences(int) to authenticated;
