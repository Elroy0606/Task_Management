'use client'
import AdminBoard from './components/AdminBoard'
import AuthGate from './components/AuthGate'
import ChangePassword from './components/ChangePassword'
import EmployeeView from './components/EmployeeView'
import Toasts from './components/Toasts'
import { StoreProvider, useStore } from '@/lib/store'

export default function Home() {
  return (
    <StoreProvider>
      <Router />
      <Toasts />
    </StoreProvider>
  )
}

/**
 * Role routing: admins and supervisors → Team Overview (supervisors see only their own people),
 * staff → My Tasks. Accounts with a temporary password must choose their own first.
 * What each role can read or change is enforced by RLS, not by this routing.
 */
function Router() {
  const { user, authReady } = useStore()

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-slate-900 flex items-center justify-center">
        <p className="text-orange-500 font-bold animate-pulse text-xl tracking-tighter uppercase">Loading Celsun Tasks…</p>
      </div>
    )
  }
  if (!user) return <AuthGate />
  if (user.must_change_password) return <ChangePassword />
  return user.role === 'admin' || user.role === 'supervisor' ? (
    <AdminBoard key={user.id} />
  ) : (
    <EmployeeView key={user.id} />
  )
}
