import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmtDate, toISO } from '../lib/constants'
import { Empty } from '../components/ui'

interface Pending { activity_id: string; activity_name: string; school_name: string; date: string; monitors: string | null }
interface Absence { student_id: string; student_name: string; activity_id: string; activity_name: string; school_name: string; consecutive: number; last_date: string }

export default function Dashboard() {
  const { profile, can, isMonitor } = useAuth()
  const [days, setDays] = useState(14)
  const [pending, setPending] = useState<Pending[] | null>(null)
  const [absences, setAbsences] = useState<Absence[] | null>(null)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const showAtt = isMonitor || can('assistencia')

  useEffect(() => {
    if (!showAtt) return
    const from = new Date(); from.setDate(from.getDate() - days)
    supabase.rpc('pending_attendance', { p_from: toISO(from), p_to: toISO(new Date()) }).then(({ data }) => setPending((data ?? []) as Pending[]))
    supabase.rpc('repeated_absences', { p_min: 3 }).then(({ data }) => setAbsences((data ?? []) as Absence[]))
  }, [days, showAtt])

  useEffect(() => {
    const tables: [string, string][] = [['schools', 'escoles'], ['activities', 'activitats'], ['monitors', 'monitors'], ['students', 'alumnes']]
    tables.filter(([, m]) => can(m)).forEach(([t]) => {
      supabase.from(t).select('id', { count: 'exact', head: true }).then(({ count }) => setCounts((c) => ({ ...c, [t]: count ?? 0 })))
    })
  }, [profile])

  const grouped = useMemo(() => {
    const m = new Map<string, Pending & { dates: string[] }>()
    for (const p of pending ?? []) {
      const g = m.get(p.activity_id) ?? { ...p, dates: [] }
      g.dates.push(p.date); m.set(p.activity_id, g)
    }
    return [...m.values()].sort((a, b) => b.dates.length - a.dates.length)
  }, [pending])

  return (
    <div>
      <div className="page-head"><h1>Hola, {profile?.full_name?.split(' ')[0]}</h1></div>
      {Object.keys(counts).length > 0 && (
        <div className="stats">
          {counts.schools != null && <Link to="/escoles" className="stat"><b>{counts.schools}</b><span>Escoles</span></Link>}
          {counts.activities != null && <Link to="/activitats" className="stat"><b>{counts.activities}</b><span>Activitats</span></Link>}
          {counts.monitors != null && <Link to="/monitors" className="stat"><b>{counts.monitors}</b><span>Monitors</span></Link>}
          {counts.students != null && <Link to="/alumnes" className="stat"><b>{counts.students}</b><span>Alumnes</span></Link>}
        </div>
      )}
      {showAtt && (
        <>
          <div className="section-head">
            <h2>⚠ Llistes sense passar</h2>
            <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={7}>Darrers 7 dies</option><option value={14}>Darrers 14 dies</option><option value={31}>Darrer mes</option><option value={90}>Darrers 3 mesos</option>
            </select>
          </div>
          {pending === null ? <Empty>Carregant…</Empty> : pending.length === 0 ? <Empty>Totes les llistes estan al dia. 👏</Empty> : (
            <>
              <p className="muted">{pending.length} llistes pendents en {grouped.length} activitats.</p>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Activitat</th><th>Escola</th><th>Monitors</th><th>Dies pendents</th><th /></tr></thead>
                  <tbody>{grouped.map((g) => (
                    <tr key={g.activity_id}>
                      <td><strong>{g.activity_name}</strong></td><td>{g.school_name}</td><td>{g.monitors}</td>
                      <td><span className="tag bad">{g.dates.length}</span> <span className="muted">{g.dates.slice(0, 4).map((d) => fmtDate(d).slice(0, 5)).join(', ')}{g.dates.length > 4 ? '…' : ''}</span></td>
                      <td className="actions"><Link className="button small" to={`/assistencia/${g.activity_id}/${g.dates[0]}`}>Passar llista</Link></td>
                    </tr>))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <div className="section-head"><h2>Alumnes amb 3 o més faltes seguides</h2></div>
          {absences === null ? <Empty>Carregant…</Empty> : absences.length === 0 ? <Empty>Cap alumne amb faltes reiterades.</Empty> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Alumne</th><th>Activitat</th><th>Escola</th><th>Faltes seguides</th><th>Darrera sessió</th></tr></thead>
                <tbody>{absences.map((a) => (
                  <tr key={a.student_id + a.activity_id}>
                    <td><strong>{a.student_name}</strong></td>
                    <td><Link to={`/activitats/${a.activity_id}`}>{a.activity_name}</Link></td>
                    <td>{a.school_name}</td><td><span className="tag bad">{a.consecutive}</span></td><td>{fmtDate(a.last_date)}</td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
