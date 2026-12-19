-- ════════════════════════════════════════════════════════════════════════════
-- Celsun Tasks — roles (admin / supervisor / staff), password-checked role
-- changes, and a permanent, tamper-evident activity log.
--
-- Run AFTER 20261206000000_task_tracker.sql. Safe to run again.
--
-- What this adds
--   • Three roles. Supervisors are people with role 'supervisor' who have
--     staff linked to them in task_supervisors.
--   • Role changes are possible ONLY through the server's admin routes (service
--     role). A logged-in admin can no longer change anyone's role or active
--     flag directly through the database API.
--   • activity log (audit_log): every task, comment, profile, role and link
--     change is recorded by database triggers, which the website and API can't
--     skip. Rows can't be edited or deleted by anyone, and each row is chained
--     to the one before it by a SHA-256 hash, so any tampering is detectable
--     with task_audit_verify(). Only admins can read it.
-- ════════════════════════════════════════════════════════════════════════════

-- ── A. Columns ──────────────────────────────────────────────────────────────
alter table public.profiles add column if not exists active boolean not null default true;
alter table public.profiles add column if not exists must_change_password boolean not null default false;

-- ── B. Three roles ──────────────────────────────────────────────────────────
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'supervisor', 'staff'));

-- ── C. Website users may change only their own name and job title ──────────
-- Role, active status and must-change flags are not writable through the API
-- for logged-in users. The server routes (service role) and the functions below
-- are the only way to change them.
revoke update on public.profiles from authenticated;
grant update (full_name, job_title) on public.profiles to authenticated;

-- ── D. Supervisor links: supervisor must be a supervisor; employee must be staff
create or replace function public.task_supervisors_check()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles where id = new.supervisor_id and role = 'supervisor') then
    raise exception 'Only a person with the supervisor role can supervise others' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = new.employee_id and role = 'staff') then
    raise exception 'Only staff can be assigned to a supervisor' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists task_supervisors_check_trg on public.task_supervisors;
create trigger task_supervisors_check_trg
  before insert or update on public.task_supervisors
  for each row execute function public.task_supervisors_check();

-- ── E. Activity log ─────────────────────────────────────────────────────────
create table if not exists public.audit_log (
  seq         bigint generated always as identity primary key,
  occurred_at timestamptz not null,
  actor_id    uuid,                          -- null = automatic / system change
  action      text not null,                 -- e.g. tasks.update, profiles.update, user.create
  target_type text not null,                 -- table or entity name
  target_id   text not null,
  details     jsonb not null default '{}'::jsonb,
  prev_hash   text,                          -- hash of the previous row (null for the first)
  row_hash    text not null
);
create index if not exists audit_log_target_idx on public.audit_log (target_type, target_id);

-- Hash of one entry. Used when writing and when verifying, so both always agree.
create or replace function public.task_audit_hash(
  p_prev text, p_ts timestamptz, p_actor uuid, p_action text,
  p_ttype text, p_tid text, p_details jsonb)
returns text
language sql stable
as $$
  select encode(sha256(convert_to(
    coalesce(p_prev, '') || '|' ||
    ((extract(epoch from p_ts) * 1000000)::bigint)::text || '|' ||
    coalesce(p_actor::text, '') || '|' ||
    p_action || '|' || p_ttype || '|' || p_tid || '|' ||
    p_details::text,
    'UTF8')), 'hex');
$$;

-- The only place rows are written. Not granted to anyone; triggers and the
-- functions below call it (they run with the owner's rights).
create or replace function public.task_audit_write(
  p_actor uuid, p_action text, p_ttype text, p_tid text, p_details jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  prev text;
  ts timestamptz := clock_timestamp();
  det jsonb := coalesce(p_details, '{}'::jsonb);
begin
  -- One writer at a time, so the chain can't fork.
  perform pg_advisory_xact_lock(hashtext('celsun_audit_chain'));
  select row_hash into prev from public.audit_log order by seq desc limit 1;
  insert into public.audit_log (occurred_at, actor_id, action, target_type, target_id, details, prev_hash, row_hash)
  values (ts, p_actor, p_action, p_ttype, p_tid, det, nullif(prev, ''),
          public.task_audit_hash(prev, ts, p_actor, p_action, p_ttype, p_tid, det));
end $$;

-- Recompute the whole chain. Returns ok = true, or the first sequence number that doesn't match.
create or replace function public.task_audit_verify()
returns table (ok boolean, rows_checked bigint, first_bad_seq bigint)
language plpgsql security definer set search_path = public
as $$
declare
  r record;
  prev text := '';
  n bigint := 0;
begin
  if not public.task_is_admin() then
    raise exception 'Only admins can check the activity log' using errcode = '42501';
  end if;
  for r in select * from public.audit_log order by seq loop
    n := n + 1;
    if coalesce(r.prev_hash, '') <> prev
       or r.row_hash <> public.task_audit_hash(prev, r.occurred_at, r.actor_id, r.action, r.target_type, r.target_id, r.details) then
      return query select false, n, r.seq;
      return;
    end if;
    prev := r.row_hash;
  end loop;
  return query select true, n, null::bigint;
end $$;

-- Permanent: no update, no delete, no truncate. Applies to every role, including admins.
create or replace function public.task_audit_immutable()
returns trigger language plpgsql
as $$
begin
  raise exception 'The activity log is permanent and cannot be changed or deleted' using errcode = '42501';
end $$;

drop trigger if exists audit_log_no_change on public.audit_log;
create trigger audit_log_no_change
  before update or delete on public.audit_log
  for each row execute function public.task_audit_immutable();

drop trigger if exists audit_log_no_truncate on public.audit_log;
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.task_audit_immutable();

alter table public.audit_log enable row level security;

drop policy if exists audit_log_admin_select on public.audit_log;
create policy audit_log_admin_select on public.audit_log for select to authenticated
  using (public.task_is_admin());

revoke all on public.audit_log from anon, authenticated, service_role;
grant select on public.audit_log to authenticated;

revoke all on function public.task_audit_write(uuid, text, text, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.task_audit_verify() from public, anon;
grant execute on function public.task_audit_verify() to authenticated;

-- ── F. Automatic recording of every change ──────────────────────────────────
-- Actor = the logged-in user, or (for server routes) the admin named by
-- task_admin_* below. Blank = automatic system change.
create or replace function public.task_audit_row()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  actor uuid := coalesce(auth.uid(), nullif(current_setting('app.audit_actor', true), '')::uuid);
  old_j jsonb;
  new_j jsonb;
  det jsonb;
  act text;
  tid text;
begin
  if tg_op = 'INSERT' then
    new_j := to_jsonb(new);
    act := tg_table_name || '.insert';
    det := new_j - 'updated_at';
  elsif tg_op = 'DELETE' then
    old_j := to_jsonb(old);
    act := tg_table_name || '.delete';
    det := old_j - 'updated_at';
  else
    old_j := to_jsonb(old);
    new_j := to_jsonb(new);
    act := tg_table_name || '.update';
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)), '{}'::jsonb)
      into det
      from jsonb_each(old_j) o
      join jsonb_each(new_j) n on n.key = o.key
     where o.value is distinct from n.value
       and n.key not in ('updated_at', 'window_start', 'completed_at');
    if det = '{}'::jsonb then
      return new;   -- nothing meaningful changed
    end if;
  end if;

  tid := coalesce(coalesce(new_j, old_j) ->> 'id',
                  (coalesce(new_j, old_j) ->> 'supervisor_id') || ':' || (coalesce(new_j, old_j) ->> 'employee_id'));
  perform public.task_audit_write(actor, act, tg_table_name, tid, det);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

drop trigger if exists audit_tasks on public.tasks;
create trigger audit_tasks after insert or update or delete on public.tasks
  for each row execute function public.task_audit_row();

drop trigger if exists audit_comments on public.task_comments;
create trigger audit_comments after insert or delete on public.task_comments
  for each row execute function public.task_audit_row();

drop trigger if exists audit_profiles on public.profiles;
create trigger audit_profiles after insert or update or delete on public.profiles
  for each row execute function public.task_audit_row();

drop trigger if exists audit_supervisors on public.task_supervisors;
create trigger audit_supervisors after insert or delete on public.task_supervisors
  for each row execute function public.task_audit_row();

-- ── G. Admin operations for the server routes (service role only) ───────────
-- Each one re-checks that p_actor is an active admin, records who did it, and
-- makes the change in the same transaction.

create or replace function public._task_assert_admin(p_actor uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles where id = p_actor and role = 'admin' and active) then
    raise exception 'Admins only' using errcode = '42501';
  end if;
end $$;

-- Change someone's role. Demotions and admin promotions are confirmed by the
-- route with the admin's password before this is called.
create or replace function public.task_admin_set_role(p_actor uuid, p_target uuid, p_new_role text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  cur_role text;
  cur_active boolean;
  other_admins int;
begin
  perform public._task_assert_admin(p_actor);
  if p_new_role not in ('admin', 'supervisor', 'staff') then
    raise exception 'Invalid role';
  end if;
  select role, active into cur_role, cur_active from public.profiles where id = p_target;
  if not found then raise exception 'Person not found'; end if;
  if cur_role = p_new_role then return; end if;

  if p_new_role <> 'staff' and exists (select 1 from public.task_supervisors where employee_id = p_target) then
    raise exception 'Remove this person''s supervisors before changing their role' using errcode = '42501';
  end if;
  if cur_role = 'supervisor' and exists (select 1 from public.task_supervisors where supervisor_id = p_target) then
    raise exception 'Unassign this supervisor''s staff before changing their role' using errcode = '42501';
  end if;
  if cur_role = 'admin' and cur_active then
    select count(*) into other_admins from public.profiles where role = 'admin' and active and id <> p_target;
    if other_admins = 0 then
      raise exception 'There must always be at least one active admin' using errcode = '42501';
    end if;
  end if;

  perform set_config('app.audit_actor', p_actor::text, true);
  update public.profiles set role = p_new_role where id = p_target;
end $$;

-- Change name, job title, active flag and must-change flag. Only keys present in
-- p_patch are changed.
create or replace function public.task_admin_update_profile(p_actor uuid, p_target uuid, p_patch jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  cur_role text;
  cur_active boolean;
  other_admins int;
begin
  perform public._task_assert_admin(p_actor);
  select role, active into cur_role, cur_active from public.profiles where id = p_target;
  if not found then raise exception 'Person not found'; end if;

  if p_target = p_actor and p_patch ? 'active' and (p_patch ->> 'active')::boolean = false then
    raise exception 'You cannot deactivate your own account' using errcode = '42501';
  end if;
  if cur_role = 'admin' and cur_active and p_patch ? 'active' and (p_patch ->> 'active')::boolean = false then
    select count(*) into other_admins from public.profiles where role = 'admin' and active and id <> p_target;
    if other_admins = 0 then
      raise exception 'There must always be at least one active admin' using errcode = '42501';
    end if;
  end if;

  perform set_config('app.audit_actor', p_actor::text, true);
  update public.profiles set
    full_name = case when p_patch ? 'full_name' then p_patch ->> 'full_name' else full_name end,
    job_title = case when p_patch ? 'job_title' then nullif(p_patch ->> 'job_title', '') else job_title end,
    active = case when p_patch ? 'active' then (p_patch ->> 'active')::boolean else active end,
    must_change_password = case when p_patch ? 'must_change_password'
                                then (p_patch ->> 'must_change_password')::boolean
                                else must_change_password end
  where id = p_target;
end $$;

-- Replace the set of staff a supervisor manages. Missing links are removed,
-- new ones added; each change is recorded.
create or replace function public.task_admin_set_links(p_actor uuid, p_supervisor uuid, p_staff uuid[])
returns void
language plpgsql security definer set search_path = public
as $$
declare
  wanted uuid[] := coalesce(p_staff, '{}'::uuid[]);
begin
  perform public._task_assert_admin(p_actor);
  perform set_config('app.audit_actor', p_actor::text, true);
  delete from public.task_supervisors
   where supervisor_id = p_supervisor and not (employee_id = any(wanted));
  insert into public.task_supervisors (supervisor_id, employee_id)
  select p_supervisor, s from unnest(wanted) as s
  on conflict do nothing;
end $$;

-- Record an event that happens outside the database, such as creating or
-- deleting a login, or a failed password check.
create or replace function public.task_admin_log(p_actor uuid, p_action text, p_ttype text, p_tid text, p_details jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform public._task_assert_admin(p_actor);
  perform public.task_audit_write(p_actor, p_action, p_ttype, p_tid, p_details);
end $$;

revoke all on function public._task_assert_admin(uuid) from public, anon, authenticated, service_role;
revoke all on function public.task_admin_set_role(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.task_admin_update_profile(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.task_admin_set_links(uuid, uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.task_admin_log(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.task_admin_set_role(uuid, uuid, text) to service_role;
grant execute on function public.task_admin_update_profile(uuid, uuid, jsonb) to service_role;
grant execute on function public.task_admin_set_links(uuid, uuid, uuid[]) to service_role;
grant execute on function public.task_admin_log(uuid, text, text, text, jsonb) to service_role;

-- ── H. Realtime for the supervisor links ────────────────────────────────────
-- (tasks, comments, read receipts and supervisor links were added by the base file.)
