import { lazy, Suspense, useState, type ReactNode } from 'react'
import { BrowserRouter, Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { supabase } from './lib/supabase'
import Login, { ChangePassword } from './pages/Login'
import Dashboard from './pages/Dashboard'
import Schools from './pages/Schools'
import Activities from './pages/Activities'
import ActivityDetail from './pages/ActivityDetail'
import Monitors from './pages/Monitors'
import Students from './pages/Students'
import { AttendanceDay, TakeAttendance } from './pages/Attendance'
import Users from './pages/Users'
import Closures from './pages/Closures'
import { Empty } from './components/ui'
import MonitorDetail from './pages/MonitorDetail'
import Visits from './pages/Visits'
import Tasks from './pages/Tasks'
import { Billing, Charges, MaterialPage, UnpaidPage } from './pages/Treasury'
import { MonitorExpenses, Payroll, Substitutions } from './pages/Payroll'

const Import = lazy(() => import('./pages/Import'))

function Guard({ ok, children }: { ok: boolean; children: ReactNode }) {
  return ok ? <>{children}</> : <Empty>No tens permís per veure aquesta secció. Demana-ho a l'administrador.</Empty>
}

function Shell() {
  const { session, profile, loading, can, isAdmin, isMonitor } = useAuth()
  const [open, setOpen] = useState(false)
  if (loading) return <div className="center">Carregant…</div>
  if (!session) return <Login />
  if (!profile) return <div className="center">No s'ha trobat el perfil d'aquest usuari. <button className="link" onClick={() => supabase.auth.signOut()}>Sortir</button></div>
  if (!profile.active) return <div className="center">Aquest usuari està desactivat. <button className="link" onClick={() => supabase.auth.signOut()}>Sortir</button></div>

  const att = isMonitor || can('assistencia')
  const nav = (to: string, label: string, show = true) =>
    show && <NavLink to={to} end={to === '/'} onClick={() => setOpen(false)}>{label}</NavLink>

  return (
    <div className="shell">
      <header className="topbar">
        <button className="icon menu" onClick={() => setOpen(!open)} aria-label="Menú">☰</button>
        <div className="brand"><img src="/logo-blanc.png" alt="Recrea't" /><small>ERP</small></div>
      </header>
      <aside className={open ? 'open' : ''}>
        <div className="brand"><img src="/logo-blanc.png" alt="Recrea't" /><small>ERP</small></div>
        <nav>
          {nav('/', 'Inici')}
          {att && <div className="nav-group">Assistència</div>}
          {nav('/assistencia', 'Passar llista', att)}
          {(can('escoles') || can('activitats') || can('alumnes')) && <div className="nav-group">Activitats</div>}
          {nav('/escoles', 'Escoles', can('escoles'))}
          {nav('/activitats', 'Activitats', can('activitats'))}
          {nav('/alumnes', 'Alumnes', can('alumnes'))}
          {nav('/festius', 'Festius', can('activitats'))}
          {!isMonitor && <div className="nav-group">Treballadors</div>}
          {nav('/monitors', 'Monitors', can('monitors'))}
          {nav('/visites', 'Visites i avaluacions', can('visites'))}
          {nav('/tasques', 'Tasques', !isMonitor)}
          {(can('tresoreria') || can('nomines')) && <div className="nav-group">Tresoreria</div>}
          {nav('/tresoreria/cobraments', 'Cobraments', can('tresoreria'))}
          {nav('/tresoreria/girs', 'Imports a girar', can('tresoreria'))}
          {nav('/tresoreria/impagats', 'Impagats', can('tresoreria'))}
          {nav('/tresoreria/material', 'Material', can('tresoreria'))}
          {nav('/nomines', 'Nòmines', can('nomines'))}
          {nav('/nomines/substitucions', 'Substitucions', can('nomines'))}
          {nav('/nomines/despeses', 'Tiquets i km', can('nomines'))}
          {isAdmin && <div className="nav-group">Administració</div>}
          {nav('/usuaris', 'Usuaris i permisos', isAdmin)}
          {nav('/importar', 'Importar del Drive', isAdmin)}
        </nav>
        <div className="me">
          <div><strong>{profile.full_name}</strong><div className="muted">{profile.email}</div></div>
          <NavLink to="/contrasenya" onClick={() => setOpen(false)}>Canviar contrasenya</NavLink>
          <button className="link" onClick={() => supabase.auth.signOut()}>Sortir</button>
        </div>
      </aside>
      <main>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/assistencia" element={<Guard ok={att}><AttendanceDay /></Guard>} />
          <Route path="/assistencia/:activityId/:date" element={<Guard ok={att}><TakeAttendance /></Guard>} />
          <Route path="/escoles" element={<Guard ok={can('escoles')}><Schools /></Guard>} />
          <Route path="/activitats" element={<Guard ok={can('activitats')}><Activities /></Guard>} />
          <Route path="/activitats/:id" element={<Guard ok={can('activitats') || can('alumnes')}><ActivityDetail /></Guard>} />
          <Route path="/alumnes" element={<Guard ok={can('alumnes')}><Students /></Guard>} />
          <Route path="/festius" element={<Guard ok={can('activitats')}><Closures /></Guard>} />
          <Route path="/monitors" element={<Guard ok={can('monitors')}><Monitors /></Guard>} />
          <Route path="/monitors/:id" element={<Guard ok={can('monitors')}><MonitorDetail /></Guard>} />
          <Route path="/visites" element={<Guard ok={can('visites')}><Visits /></Guard>} />
          <Route path="/tasques" element={<Guard ok={!isMonitor}><Tasks /></Guard>} />
          <Route path="/tresoreria/cobraments" element={<Guard ok={can('tresoreria')}><Charges /></Guard>} />
          <Route path="/tresoreria/girs" element={<Guard ok={can('tresoreria')}><Billing /></Guard>} />
          <Route path="/tresoreria/impagats" element={<Guard ok={can('tresoreria')}><UnpaidPage /></Guard>} />
          <Route path="/tresoreria/material" element={<Guard ok={can('tresoreria')}><MaterialPage /></Guard>} />
          <Route path="/nomines" element={<Guard ok={can('nomines')}><Payroll /></Guard>} />
          <Route path="/nomines/substitucions" element={<Guard ok={can('nomines')}><Substitutions /></Guard>} />
          <Route path="/nomines/despeses" element={<Guard ok={can('nomines')}><MonitorExpenses /></Guard>} />
          <Route path="/importar" element={<Guard ok={isAdmin}><Suspense fallback={<Empty>Carregant…</Empty>}><Import /></Suspense></Guard>} />
          <Route path="/usuaris" element={<Guard ok={isAdmin}><Users /></Guard>} />
          <Route path="/contrasenya" element={<ChangePassword />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter><Shell /></BrowserRouter>
    </AuthProvider>
  )
}
