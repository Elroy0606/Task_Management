// lib/repo/types.ts — the single query layer the UI talks to.
// Two implementations: Supabase (production, RLS-enforced) and Demo (local, same rules in code).
import type {
  AuditCheck,
  AuditEntry,
  CommentRead,
  NewTaskInput,
  NewUserInput,
  Profile,
  Role,
  SessionUser,
  SupervisorLink,
  Task,
  TaskComment,
  TaskPatch,
  UserPatch,
} from '../types'

export interface Snapshot {
  profiles: Profile[]
  tasks: Task[]
  comments: TaskComment[]
  reads: CommentRead[]
  links: SupervisorLink[]
}

export interface Repo {
  readonly mode: 'supabase' | 'demo'
  getSession(): Promise<SessionUser | null>
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  onAuthChange(cb: () => void): () => void
  /** Sets a new password for the signed-in user and clears the must-change flag. */
  changeOwnPassword(newPassword: string): Promise<void>

  /** Everything the signed-in user is allowed to see (RLS-scoped). */
  load(): Promise<Snapshot>
  /** Fires whenever data the user can see changes (realtime / other tabs). */
  subscribe(cb: () => void): () => void

  /** Admin, or the employee's supervisor (for their own people). */
  createTasks(input: NewTaskInput, assigneeIds: string[]): Promise<void>
  /** Staff may only change status / status_note on their own tasks. */
  updateTask(id: string, patch: TaskPatch): Promise<void>
  addComment(taskId: string, body: string): Promise<void>
  markRead(taskId: string): Promise<void>

  /** Admin only: delete a task and its comments and read receipts. */
  deleteTask(id: string): Promise<void>
  /** Admin only: delete one comment from a thread. */
  deleteComment(id: string): Promise<void>

  /** Admin only: create a login as staff with a temporary password. */
  adminCreateUser(input: NewUserInput): Promise<void>
  /** Admin only: change name, title, or active status of another person. */
  adminUpdateUser(id: string, patch: UserPatch): Promise<void>
  /** Admin only: remove a person's login. Refused while tasks are still assigned to them. */
  adminDeleteUser(id: string): Promise<void>
  /** Admin only: change a role. Demotions and promotions to admin need the admin's password. */
  adminSetRole(id: string, role: Role, adminPassword?: string): Promise<void>
  /** Admin only: replace the list of staff a supervisor manages. */
  adminSetSupervisees(supervisorId: string, staffIds: string[]): Promise<void>

  /** Admin only: the full activity log, newest first. */
  adminActivity(limit?: number): Promise<AuditEntry[]>
  /** Admin only: recompute the activity log's hash chain. */
  adminVerifyActivity(): Promise<AuditCheck>
}
