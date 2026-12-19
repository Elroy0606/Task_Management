// lib/seedData.ts — realistic sample data, shared by Demo Mode and scripts/seed.ts.
// Import-free on purpose (see lib/tzcore.ts). Everything is relative to `now`
// so the seed always produces the full spread: green / amber / red / overdue /
// completed, plus hourly, EOD and weekly deadlines.

export type SeedPerson = {
  key: string
  email: string
  full_name: string
  role: 'admin' | 'staff'
  job_title: string
}

export type SeedTask = {
  key: string
  assignee: string // person key
  title: string
  description: string
  priority: 'low' | 'normal' | 'high' | 'urgent'
  tag: string
  status: 'not_started' | 'in_progress' | 'blocked' | 'completed'
  deadline_kind: 'time' | 'eod' | 'datetime' | 'none'
  due_at: Date | null
  window_start: Date
  completed_at: Date | null
  status_note: string | null
}

export type SeedComment = {
  task: string // task key
  author: string // person key
  body: string
  minutesAgo: number
  kind?: 'comment' | 'status'
  status?: SeedTask['status']
}

export type SeedHelpers = {
  now: Date
  /** EOD on the team-calendar day `offset` days from today. */
  eod: (offset: number) => Date
  /** EOD on the last working day of this week. */
  eodWeek: () => Date
  /** Start of the working day (9:30 AM) `offset` days from today. */
  dayStart: (offset: number) => Date
}

export const SEED_PEOPLE: SeedPerson[] = [
  { key: 'admin', email: 'admin@celsun.demo', full_name: 'Sanjay Kulkarni', role: 'admin', job_title: 'Operations Lead' },
  { key: 'ravi', email: 'ravi@celsun.demo', full_name: 'Ravi Patil', role: 'staff', job_title: 'Site Technician' },
  { key: 'neha', email: 'neha@celsun.demo', full_name: 'Neha Deshpande', role: 'staff', job_title: 'Inventory & Dispatch' },
  { key: 'arjun', email: 'arjun@celsun.demo', full_name: 'Arjun Rao', role: 'staff', job_title: 'Field Installer' },
  { key: 'meera', email: 'meera@celsun.demo', full_name: 'Meera Iyer', role: 'staff', job_title: 'Accounts & Admin' },
]

export const DEMO_PASSWORD = 'CelsunDemo#2026'

export function buildSeedTasks(h: SeedHelpers): { tasks: SeedTask[]; comments: SeedComment[] } {
  const { now } = h
  const m = (mins: number) => new Date(now.getTime() + mins * 60_000)
  // If today's EOD is too close (or past), EOD tasks roll to tomorrow so the seed
  // still shows a healthy mix regardless of what time it's run.
  const eodTarget = h.eod(0).getTime() - now.getTime() > 90 * 60_000 ? h.eod(0) : h.eod(1)
  const eodStart = eodTarget.getTime() === h.eod(0).getTime() ? h.dayStart(0) : m(-60)
  const weekDue = h.eodWeek().getTime() - now.getTime() > 26 * 3600_000 ? h.eodWeek() : h.eod(3)

  const T = (t: Omit<SeedTask, 'completed_at' | 'status_note'> & Partial<SeedTask>): SeedTask => ({
    completed_at: null,
    status_note: null,
    ...t,
  })

  const tasks: SeedTask[] = [
    // ── Ravi — site technician ────────────────────────────────────
    T({ key: 'r1', assignee: 'ravi', title: 'Inspect 5 kW rooftop inverter — Hadapsar site', description: 'Customer reports intermittent shutdowns around noon. Check DC isolator, inverter error log and string voltages. Photograph the inverter display and upload to the site folder.\n\nBring the clamp meter and spare MC4 connectors.', priority: 'urgent', tag: 'Site Visit', status: 'in_progress', deadline_kind: 'time', due_at: m(40), window_start: m(-300) }), // red
    T({ key: 'r2', assignee: 'ravi', title: 'Submit daily safety checklist', description: 'PPE check, ladder inspection and site hazard sign-off for today\'s jobs.', priority: 'normal', tag: 'Safety', status: 'not_started', deadline_kind: 'eod', due_at: eodTarget, window_start: eodStart }), // EOD
    T({ key: 'r3', assignee: 'ravi', title: 'Replace surge protector in ACDB — Kothrud', description: 'Old SPD failed during last week\'s storm. Replacement unit is in van stock.', priority: 'high', tag: 'Maintenance', status: 'blocked', deadline_kind: 'time', due_at: m(-35), window_start: m(-6 * 60), status_note: 'Gate locked, customer not reachable. Need a new slot.' }), // overdue
    T({ key: 'r4', assignee: 'ravi', title: 'Calibrate irradiance sensor at warehouse array', description: 'Compare against the reference cell and log the offset.', priority: 'low', tag: 'Maintenance', status: 'completed', deadline_kind: 'time', due_at: m(60), window_start: m(-240), completed_at: m(-95), status_note: 'Offset was +2.1%, corrected and logged.' }), // done

    // ── Neha — inventory & dispatch ───────────────────────────────
    T({ key: 'n1', assignee: 'neha', title: 'Dispatch shipment SH-1042 to Nashik', description: '12 panels (540 Wp), 2 inverters, mounting kit. Confirm the e-way bill before the truck leaves and share the tracking link with the customer.', priority: 'high', tag: 'Dispatch', status: 'in_progress', deadline_kind: 'time', due_at: m(110), window_start: m(-180) }), // amber
    T({ key: 'n2', assignee: 'neha', title: 'Stock count — MC4 connectors & DC cable', description: 'Physical count vs system balance for bins A3–A7. Flag any variance above 5%.', priority: 'normal', tag: 'Inventory', status: 'not_started', deadline_kind: 'eod', due_at: eodTarget, window_start: eodStart }),
    T({ key: 'n3', assignee: 'neha', title: 'Generate QR labels for new ACDB panel batch', description: 'Batch of 24 ACDB panels arrived today. Generate QR labels with the QR tool so each panel links to its wiring drawing and manual, then stick them before the units go to racking.', priority: 'normal', tag: 'Inventory', status: 'not_started', deadline_kind: 'eod', due_at: weekDue, window_start: m(-24 * 60) }), // weekly
    T({ key: 'n4', assignee: 'neha', title: 'Receive inbound PO-3381 from supplier', description: 'Check quantities against the PO and record any damaged units.', priority: 'normal', tag: 'Inventory', status: 'completed', deadline_kind: 'time', due_at: m(-30), window_start: m(-300), completed_at: m(-70) }),

    // ── Arjun — field installer ───────────────────────────────────
    T({ key: 'a1', assignee: 'arjun', title: 'Install mounting structure — Baner villa', description: 'Elevated GI structure, 3 kW system. Layout drawing rev C is final. Confirm roof waterproofing with the owner before drilling.', priority: 'high', tag: 'Installation', status: 'in_progress', deadline_kind: 'eod', due_at: weekDue, window_start: m(-26 * 60) }), // green weekly
    T({ key: 'a2', assignee: 'arjun', title: 'Earthing pit resistance test — Wakad', description: 'Record readings for all three pits. Must be under 5 Ω for handover.', priority: 'urgent', tag: 'Site Visit', status: 'not_started', deadline_kind: 'time', due_at: m(25), window_start: m(-150) }), // red
    T({ key: 'a3', assignee: 'arjun', title: 'Upload commissioning photos — Aundh project', description: 'Panel array, inverter, ACDB, earthing and the net-meter. Name files by component.', priority: 'normal', tag: 'Documentation', status: 'not_started', deadline_kind: 'time', due_at: m(-120), window_start: m(-8 * 60) }), // overdue
    T({ key: 'a4', assignee: 'arjun', title: 'Pick up torque wrench from calibration lab', description: '', priority: 'low', tag: 'Admin', status: 'not_started', deadline_kind: 'none', due_at: null, window_start: m(-60) }),

    // ── Meera — accounts & admin ──────────────────────────────────
    T({ key: 'e1', assignee: 'meera', title: 'Follow up on pending invoice — Sunrise Apartments', description: 'Invoice INV-2219 is 21 days overdue. Call the society treasurer, then send a polite reminder email with the invoice attached.', priority: 'high', tag: 'Follow-up', status: 'in_progress', deadline_kind: 'eod', due_at: eodTarget, window_start: eodStart }),
    T({ key: 'e2', assignee: 'meera', title: 'Prepare net-metering application — Baner villa', description: 'Collect the load sanction letter, electricity bill, ID proof and single-line diagram. Submit on the MSEDCL portal.', priority: 'normal', tag: 'Documentation', status: 'not_started', deadline_kind: 'datetime', due_at: m(3 * 24 * 60 + 90), window_start: m(-60) }), // green multi-day
    T({ key: 'e3', assignee: 'meera', title: 'Reconcile petty cash for site teams', description: 'Match receipts for the last 7 days.', priority: 'normal', tag: 'Admin', status: 'not_started', deadline_kind: 'time', due_at: m(150), window_start: m(-210) }), // amber
    T({ key: 'e4', assignee: 'meera', title: 'Send weekly progress summary to director', description: '', priority: 'normal', tag: 'Admin', status: 'completed', deadline_kind: 'time', due_at: m(-15), window_start: m(-180), completed_at: m(-40), status_note: 'Sent with the site photo pack attached.' }),
  ]

  const comments: SeedComment[] = [
    { task: 'r1', author: 'admin', body: 'Customer is home after 11. Call before you go — number is on the job sheet.', minutesAgo: 240 },
    { task: 'r1', author: 'ravi', body: '', kind: 'status', status: 'in_progress', minutesAgo: 60 },
    { task: 'r1', author: 'ravi', body: 'On site now. DC isolator looks scorched, checking strings.', minutesAgo: 20 },
    { task: 'r1', author: 'admin', body: 'If the isolator is damaged, replace it from van stock and log the serial. Don\'t restart the inverter until the strings test OK.', minutesAgo: 8 },
    { task: 'r3', author: 'ravi', body: 'Gate locked, customer not reachable. Need a new slot.', kind: 'status', status: 'blocked', minutesAgo: 50 },
    { task: 'n1', author: 'admin', body: 'Customer asked for delivery before 6 PM tomorrow — make sure the transporter knows.', minutesAgo: 15 },
    { task: 'n3', author: 'admin', body: 'Use the new label template (orange border). Old stock is finished.', minutesAgo: 120 },
    { task: 'a2', author: 'admin', body: 'Client inspector arrives at the top of the hour. This one cannot slip.', minutesAgo: 5 },
    { task: 'e1', author: 'meera', body: '', kind: 'status', status: 'in_progress', minutesAgo: 90 },
    { task: 'e4', author: 'meera', body: 'Sent with the site photo pack attached.', kind: 'status', status: 'completed', minutesAgo: 40 },
  ]

  return { tasks, comments }
}
