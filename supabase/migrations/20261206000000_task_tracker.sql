-- ════════════════════════════════════════════════════════════════════════════
-- Celsun Tasks — complete database setup (tables, security rules, triggers)
-- Paste the whole file into Supabase → SQL Editor → Run. Safe to run again.
--
-- Who can do what (enforced here in Postgres, not just in the website):
--   • employee   → sees only tasks assigned to them; can change only the status
--                  and status note of those tasks, and comment on them.
--   • supervisor → an employee that the admin has linked one or more people to
--                  (table task_supervisors). Also sees, creates, edits and
--                  comments on tasks for the people linked directly to them.
--                  One employee can have several supervisors.
--   • admin      → sees and manages everything and everyone, including giving
--                  tasks to supervisors. Only admins change roles, supervisor
--                  links, or delete anything.
-- Anyone calling the Supabase API directly with their own login gets exactly
-- the rows the website shows them, nothing more. Anonymous visitors get nothing.
--
-- Sections:
--   1. Profiles (one row per person) + role helpers
--   2. Supervisor links
--   3. Tasks, comments, read receipts (tables)
--   4. Triggers (new-user default, task guard, status log, last-admin guard)
--   5. Row-level security rules
--   6. Realtime
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ── 1. Profiles ─────────────────────────────────────────────────────────────
-- One row per login. id is the same as the login's id in auth.users.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'staff' check (role in ('admin', 'staff')),
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists full_name text;
alter table public.profiles add column if not exists job_title text;
-- On when an admin created the account or reset the password: the website makes
-- the person choose their own password before anything else.
alter table public.profiles add column if not exists must_change_password boolean not null default false;
alter table public.profiles enable row level security;

-- Is the signed-in user an admin? SECURITY DEFINER so rules can call it without
-- recursing into the profiles table's own rules.
create or replace function public.task_is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ── 2. Supervisor links ─────────────────────────────────────────────────────
-- One row = "supervisor_id supervises employee_id". Deleting either person
-- removes the link. Nobody can supervise themselves.
create table if not exists public.task_supervisors (
  supervisor_id uuid not null references public.profiles(id) on delete cascade,
  employee_id   uuid not null references public.profiles(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (supervisor_id, employee_id),
  constraint task_supervisors_not_self check (supervisor_id <> employee_id)
);
create index if not exists task_supervisors_employee_idx on public.task_supervisors (employee_id);
alter table public.task_supervisors enable row level security;

-- Does the signed-in user supervise p_employee?
create or replace function public.task_supervises(p_employee uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.task_supervisors
    where supervisor_id = auth.uid() and employee_id = p_employee
  );
$$;

-- Is p_person one of the signed-in user's supervisors?
create or replace function public.task_is_my_supervisor(p_person uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.task_supervisors
    where supervisor_id = p_person and employee_id = auth.uid()
  );
$$;

-- Can the signed-in user manage p_employee's tasks? (admin, or their supervisor)
create or replace function public.task_can_manage(p_employee uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.task_is_admin() or public.task_supervises(p_employee);
$$;

-- The signed-in user clears their own "must change password" flag after
-- choosing a new password on the website.
create or replace function public.task_password_changed()
returns void
language sql security definer set search_path = public
as $$
  update public.profiles set must_change_password = false where id = auth.uid();
$$;

-- Only signed-in users may call these helpers.
revoke all on function public.task_is_admin() from public;
revoke all on function public.task_supervises(uuid) from public;
revoke all on function public.task_is_my_supervisor(uuid) from public;
revoke all on function public.task_can_manage(uuid) from public;
revoke all on function public.task_password_changed() from public;
grant execute on function public.task_is_admin() to authenticated;
grant execute on function public.task_supervises(uuid) to authenticated;
grant execute on function public.task_is_my_supervisor(uuid) to authenticated;
grant execute on function public.task_can_manage(uuid) to authenticated;
grant execute on function public.task_password_changed() to authenticated;

-- ── 3. Tasks, comments, read receipts ───────────────────────────────────────
create table if not exists public.tasks (
  id            uuid primary key default gen_random_uuid(),
  batch_id      uuid,                                   -- shared by copies from one multi-assign
  title         text not null check (char_length(title) between 1 and 200),
  description   text not null default '' check (char_length(description) <= 5000),
  assignee_id   uuid not null references public.profiles(id) on delete cascade,  -- who does it
  created_by    uuid references public.profiles(id) on delete set null,         -- who gave it
  status        text not null default 'not_started'
                check (status in ('not_started', 'in_progress', 'blocked', 'completed')),
  priority      text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  tag           text check (char_length(tag) <= 40),
  deadline_kind text not null default 'datetime' check (deadline_kind in ('time', 'eod', 'datetime', 'none')),
  due_at        timestamptz,                            -- always UTC; displayed in team TZ
  window_start  timestamptz not null default now(),     -- countdown window start
  status_note   text check (char_length(status_note) <= 1000),
  completed_at  timestamptz,
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint tasks_deadline_consistent check ((deadline_kind = 'none') = (due_at is null))
);
create index if not exists tasks_assignee_active_idx on public.tasks (assignee_id, archived_at, due_at);
create index if not exists tasks_due_idx on public.tasks (due_at) where archived_at is null;

-- Comments: typed by people ('comment') or written by the status trigger ('status').
create table if not exists public.task_comments (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid not null references public.tasks(id) on delete cascade,
  author_id  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body       text not null default '' check (char_length(body) <= 2000),
  kind       text not null default 'comment' check (kind in ('comment', 'status')),
  status     text check (status in ('not_started', 'in_progress', 'blocked', 'completed')),
  created_at timestamptz not null default now(),
  constraint task_comments_body_required check (kind = 'status' or char_length(trim(body)) > 0)
);
create index if not exists task_comments_task_idx on public.task_comments (task_id, created_at);

-- When each person last opened each task (drives "new comment" badges and "Seen").
create table if not exists public.task_comment_reads (
  task_id      uuid not null references public.tasks(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (task_id, user_id)
);

-- ── 4. Triggers ─────────────────────────────────────────────────────────────

-- New login → profile with role 'staff'. The role is NEVER read from sign-up
-- data (the person controls that); only an admin can promote someone.
create or replace function public.task_handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
          'staff')
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(public.profiles.full_name, excluded.full_name);
  return new;
end $$;

drop trigger if exists task_on_auth_user_created on auth.users;
create trigger task_on_auth_user_created
  after insert on auth.users
  for each row execute function public.task_handle_new_user();

-- Never leave the company without an admin (covers demoting, and deleting the
-- login in Authentication → Users, which cascades to profiles).
create or replace function public.task_profiles_guard()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if old.role = 'admin' and (tg_op = 'DELETE' or new.role is distinct from 'admin') then
    if not exists (select 1 from public.profiles where role = 'admin' and id <> old.id) then
      raise exception 'There must always be at least one admin' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

drop trigger if exists task_profiles_guard_trg on public.profiles;
create trigger task_profiles_guard_trg
  before update or delete on public.profiles
  for each row execute function public.task_profiles_guard();

-- Task guard: which columns each person may change, and dates the server owns.
--   • Admins change anything.
--   • A supervisor changes details only when the task's old AND new assignee are
--     both their people (so they can't move a task off their team).
--   • Everyone else (including a supervisor on their own task) may change only
--     status and status_note.
create or replace function public.task_guard()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  can_edit boolean;
begin
  -- Service-role / SQL Editor context (maintenance). Website users always have auth.uid().
  if auth.uid() is null then
    if tg_op = 'INSERT' and new.status = 'completed' and new.completed_at is null then
      new.completed_at := now();
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.created_by   := auth.uid();
    new.window_start := now();
    new.completed_at := case when new.status = 'completed' then now() else null end;
    new.archived_at  := null;
    new.created_at   := now();
    new.updated_at   := now();
    return new;
  end if;

  -- UPDATE
  can_edit := public.task_is_admin()
              or (public.task_supervises(old.assignee_id) and public.task_supervises(new.assignee_id));
  if not can_edit then
    if (new.title, new.description, new.assignee_id, new.created_by, new.priority, new.tag,
        new.deadline_kind, new.due_at, new.window_start, new.archived_at, new.batch_id, new.created_at)
       is distinct from
       (old.title, old.description, old.assignee_id, old.created_by, old.priority, old.tag,
        old.deadline_kind, old.due_at, old.window_start, old.archived_at, old.batch_id, old.created_at)
    then
      raise exception 'Only an admin or the employee''s supervisor can change task details' using errcode = '42501';
    end if;
  end if;

  -- Editing the deadline restarts the countdown window.
  if new.due_at is distinct from old.due_at then
    new.window_start := now();
  else
    new.window_start := old.window_start;
  end if;

  -- completed_at is set on completion and cleared on reopen.
  if new.status = 'completed' and old.status <> 'completed' then
    new.completed_at := now();
  elsif new.status <> 'completed' then
    new.completed_at := null;
  else
    new.completed_at := old.completed_at;
  end if;

  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists task_guard_trg on public.tasks;
create trigger task_guard_trg
  before insert or update on public.tasks
  for each row execute function public.task_guard();

-- Status / note changes are logged into the comment thread by the database, so
-- the history can't be faked or skipped.
create or replace function public.task_log_status()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then return new; end if;
  if new.status is distinct from old.status
     or (new.status_note is distinct from old.status_note and coalesce(trim(new.status_note), '') <> '') then
    insert into public.task_comments (task_id, author_id, body, kind, status)
    values (new.id, auth.uid(),
            case when new.status_note is distinct from old.status_note then coalesce(trim(new.status_note), '') else '' end,
            'status',
            new.status);
  end if;
  return new;
end $$;

drop trigger if exists task_log_status_trg on public.tasks;
create trigger task_log_status_trg
  after update on public.tasks
  for each row execute function public.task_log_status();

-- ── 5. Row-level security ───────────────────────────────────────────────────
alter table public.tasks              enable row level security;
alter table public.task_comments      enable row level security;
alter table public.task_comment_reads enable row level security;

-- profiles: see yourself, admins, your supervisors and your people. Admins see all.
drop policy if exists "tasks_profiles_select" on public.profiles;
create policy "tasks_profiles_select" on public.profiles for select to authenticated
  using (id = auth.uid()
         or role = 'admin'
         or public.task_is_admin()
         or public.task_supervises(id)
         or public.task_is_my_supervisor(id));

-- profiles: only admins edit (stops anyone promoting themselves).
drop policy if exists "tasks_profiles_admin_update" on public.profiles;
create policy "tasks_profiles_admin_update" on public.profiles for update to authenticated
  using (public.task_is_admin()) with check (public.task_is_admin());

-- task_supervisors: see links that involve you; only admins add or remove.
drop policy if exists "task_supervisors_select" on public.task_supervisors;
create policy "task_supervisors_select" on public.task_supervisors for select to authenticated
  using (supervisor_id = auth.uid() or employee_id = auth.uid() or public.task_is_admin());

drop policy if exists "task_supervisors_admin_insert" on public.task_supervisors;
create policy "task_supervisors_admin_insert" on public.task_supervisors for insert to authenticated
  with check (public.task_is_admin());

drop policy if exists "task_supervisors_admin_delete" on public.task_supervisors;
create policy "task_supervisors_admin_delete" on public.task_supervisors for delete to authenticated
  using (public.task_is_admin());

-- tasks: your own, plus anyone you can manage.
drop policy if exists "tasks_select" on public.tasks;
create policy "tasks_select" on public.tasks for select to authenticated
  using (assignee_id = auth.uid() or public.task_can_manage(assignee_id));

-- tasks: admins create for anyone; supervisors only for their people.
drop policy if exists "tasks_insert_admin" on public.tasks;
drop policy if exists "tasks_insert" on public.tasks;
create policy "tasks_insert" on public.tasks for insert to authenticated
  with check (public.task_can_manage(assignee_id));

-- tasks: update your own or ones you manage (the task guard limits which columns).
drop policy if exists "tasks_update" on public.tasks;
create policy "tasks_update" on public.tasks for update to authenticated
  using (assignee_id = auth.uid() or public.task_can_manage(assignee_id))
  with check (assignee_id = auth.uid() or public.task_can_manage(assignee_id));

-- tasks: only admins delete.
drop policy if exists "tasks_delete_admin" on public.tasks;
create policy "tasks_delete_admin" on public.tasks for delete to authenticated
  using (public.task_is_admin());

-- task_comments: on tasks you can see. People only write 'comment' rows;
-- 'status' rows come from the trigger.
drop policy if exists "task_comments_select" on public.task_comments;
create policy "task_comments_select" on public.task_comments for select to authenticated
  using (exists (select 1 from public.tasks t
                 where t.id = task_id
                   and (t.assignee_id = auth.uid() or public.task_can_manage(t.assignee_id))));

drop policy if exists "task_comments_insert" on public.task_comments;
create policy "task_comments_insert" on public.task_comments for insert to authenticated
  with check (
    author_id = auth.uid()
    and kind = 'comment'
    and exists (select 1 from public.tasks t
                where t.id = task_id
                  and (t.assignee_id = auth.uid() or public.task_can_manage(t.assignee_id)))
  );

drop policy if exists "task_comments_delete_admin" on public.task_comments;
create policy "task_comments_delete_admin" on public.task_comments for delete to authenticated
  using (public.task_is_admin());

-- task_comment_reads: your own receipts; managers also see receipts on their people's
-- tasks (for "Seen").
drop policy if exists "task_reads_select" on public.task_comment_reads;
create policy "task_reads_select" on public.task_comment_reads for select to authenticated
  using (user_id = auth.uid()
         or exists (select 1 from public.tasks t
                    where t.id = task_id and public.task_can_manage(t.assignee_id)));

drop policy if exists "task_reads_upsert" on public.task_comment_reads;
create policy "task_reads_upsert" on public.task_comment_reads for insert to authenticated
  with check (user_id = auth.uid()
              and exists (select 1 from public.tasks t
                          where t.id = task_id
                            and (t.assignee_id = auth.uid() or public.task_can_manage(t.assignee_id))));

drop policy if exists "task_reads_update" on public.task_comment_reads;
create policy "task_reads_update" on public.task_comment_reads for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Table permissions. Newer Supabase projects don't automatically let the website
-- reach new tables, so grant them explicitly. The rules above still decide WHICH
-- rows each person can see or change; these lines only open the door.
grant usage on schema public to authenticated, service_role;
grant select, update                 on public.profiles           to authenticated;
grant select, insert, update, delete on public.tasks              to authenticated;
grant select, insert, delete         on public.task_comments      to authenticated;
grant select, insert, update         on public.task_comment_reads to authenticated;
grant select, insert, delete         on public.task_supervisors   to authenticated;
-- The server-only key used by the admin People screen (create/delete logins).
grant all on public.profiles, public.tasks, public.task_comments, public.task_comment_reads,
             public.task_supervisors to service_role;

-- Anonymous (not signed in) visitors get nothing at all.
revoke all on public.profiles, public.tasks, public.task_comments, public.task_comment_reads,
              public.task_supervisors from anon;

-- ── 6. Realtime (live updates respect the rules above) ──────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['tasks', 'task_comments', 'task_comment_reads', 'task_supervisors'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; when undefined_object then null;
    end;
  end loop;
end $$;
