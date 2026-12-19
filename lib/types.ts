// lib/types.ts — mirrors supabase/migrations/*.sql

export type Role = 'admin' | 'supervisor' | 'staff'

export type TaskStatus = 'not_started' | 'in_progress' | 'blocked' | 'completed'
export type TaskPriority = 'low' | 'normal' | 'high' | 'urgent'
/** time = specific hour today · eod = End of Day on a date · datetime = custom · none = no deadline */
export type DeadlineKind = 'time' | 'eod' | 'datetime' | 'none'

export interface Profile {
  id: string
  email: string | null
  full_name: string | null
  role: Role
  job_title: string | null
  /** false = deactivated by an admin; their sign-in is blocked. */
  active: boolean
  /** true = must choose a new password before using the app. */
  must_change_password: boolean
}

/** One row of task_supervisors: `supervisor_id` supervises `employee_id`. */
export interface SupervisorLink {
  supervisor_id: string
  employee_id: string
}

export interface Task {
  id: string
  batch_id: string | null
  title: string
  description: string
  assignee_id: string
  created_by: string | null
  status: TaskStatus
  priority: TaskPriority
  tag: string | null
  deadline_kind: DeadlineKind
  due_at: string | null // ISO UTC
  window_start: string // ISO UTC — start of the countdown window
  status_note: string | null
  completed_at: string | null
  archived_at: string | null
  created_at: string
  updated_at: string
}

export interface TaskComment {
  id: string
  task_id: string
  author_id: string
  body: string
  /** 'comment' = typed by a person · 'status' = written by the DB trigger on status/note change */
  kind: 'comment' | 'status'
  status: TaskStatus | null
  created_at: string
}

export interface CommentRead {
  task_id: string
  user_id: string
  last_read_at: string
}

/** One entry from the activity log (admins only). */
export interface AuditEntry {
  seq: number
  occurred_at: string
  actor_id: string | null
  action: string
  target_type: string
  target_id: string
  details: Record<string, unknown>
}

export interface AuditCheck {
  ok: boolean
  rows_checked: number
  first_bad_seq: number | null
}

export interface SessionUser extends Profile {
  role: Role
}

export interface NewTaskInput {
  title: string
  description: string
  priority: TaskPriority
  tag: string | null
  deadline_kind: DeadlineKind
  due_at: string | null
}

export type TaskPatch = Partial<
  Pick<
    Task,
    | 'title'
    | 'description'
    | 'assignee_id'
    | 'priority'
    | 'tag'
    | 'deadline_kind'
    | 'due_at'
    | 'status'
    | 'status_note'
    | 'archived_at'
  >
>

/** Admin: create a login + profile. Always created as staff; the role is not a parameter. */
export interface NewUserInput {
  email: string
  password: string
  full_name: string
  job_title: string | null
}

/** Admin: fields that can be changed on another person's profile (not the role). */
export type UserPatch = Partial<Pick<Profile, 'full_name' | 'job_title' | 'active'>>
