import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useMonitors } from '../lib/hooks'
import { KINDS, fmtDate, hhmm, toISO } from '../lib/constants'
import type { Activity, Enrollment, Session, Student } from '../lib/types'
import { Empty, ErrorMsg, Modal, WeekdayPicker, weekdaysText } from '../components/ui'

const MONTHS = ['Gener', 'Febrer', 'Març', 'Abril', 'Maig', 'Juny', 'Juliol', 'Agost', 'Setembre', 'Octubre', 'Novembre', 'Desembre']

export default function ActivityDetail() {
  const { id } = useParams()
  const { can } = useAuth()
  const monitors = useMonitors()
  const [act, setAct] = useState<Activity | null>(null)
  const [enr, setEnr] = useState<Enrollment[]>([])
  const [error, setError] = useState<string | null>(null)
  const [addMon, setAddMon] = useState('')
  const [showEnroll, setShowEnroll] = useState(false)
  const [month, setMonth] = useState(() => toISO(new Date()).slice(0, 7))
  const [sessions, setSessions] = useState<Session[]>([])
  const [att, setAtt] = useState<{ session_id: string; student_id: string; status: string }[]>([])

  const load = async () => {
    const { data, error } = await supabase.from('activities')
      .select('*, schools(name), activity_monitors(role, monitors(id, full_name))').eq('id', id!).single()
    if (error) setError(error.message)
    setAct(data as Activity)
    const { data: e } = await supabase.from('enrollments').select('*, students(*)').eq('activity_id', id!)
    setEnr(((e ?? []) as Enrollment[]).sort((a, b) => (a.students?.last_name ?? '').localeCompare(b.students?.last_name ?? '')))
  }
  useEffect(() => { load() }, [id])

  useEffect(() => {
    const from = `${month}-01`
    const d = new Date(from); d.setMonth(d.getMonth() + 1)
    supabase.from('sessions').select('*').eq('activity_id', id!).gte('date', from).lt('date', toISO(d)).order('date')
      .then(async ({ data }) => {
        const ss = (data ?? []) as Session[]
        setSessions(ss)
        if (ss.length) {
          const { data: a } = await supabase.from('attendance').select('session_id, student_id, status').in('session_id', ss.map((s) => s.id))
          setAtt(a ?? [])
        } else setAtt([])
      })
  }, [id, month])

  const canAct = can('activitats', 'write')
  const canEnr = can('alumnes', 'write')

  const assign = async () => {
    if (!addMon) return
    const { error } = await supabase.from('activity_monitors').insert({ activity_id: id, monitor_id: addMon, role: act?.activity_monitors?.length ? 'suport' : 'titular' })
    if (error) setError(error.message); else { setAddMon(''); load() }
  }
  const unassign = async (mid: string) => {
    await supabase.from('activity_monitors').delete().eq('activity_id', id!).eq('monitor_id', mid); load()
  }
  const setRole = async (mid: string, role: string) => {
    await supabase.from('activity_monitors').update({ role }).eq('activity_id', id!).eq('monitor_id', mid); load()
  }
  const unenroll = async (e: Enrollment) => {
    const date = prompt('Data de baixa (AAAA-MM-DD):', toISO(new Date()))
    if (!date) return
    await supabase.from('enrollments').update({ end_date: date }).eq('id', e.id); load()
  }

  const grid = useMemo(() => {
    const m = new Map<string, string>()
    att.forEach((a) => m.set(a.session_id + a.student_id, a.status))
    return m
  }, [att])

  if (!act) return <Empty>{error ?? 'Carregant…'}</Empty>
  const assigned = new Set(act.activity_monitors?.map((m) => m.monitors.id))
  const today = toISO(new Date())
  const activeEnr = enr.filter((e) => !e.end_date || e.end_date >= today)
  const [y, mo] = month.split('-').map(Number)

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="muted"><Link to="/activitats">Activitats</Link> / {act.schools?.name}</div>
          <h1>{act.name}</h1>
        </div>
        <Link className="button primary" to={`/assistencia/${act.id}/${today}`}>Passar llista avui</Link>
      </div>
      <ErrorMsg error={error} />
      <div className="cards">
        <div className="card">
          <h3>Dades</h3>
          <dl>
            <dt>Tipus</dt><dd>{KINDS[act.kind]}</dd>
            <dt>Dies</dt><dd>{weekdaysText(act.weekdays)}</dd>
            <dt>Horari</dt><dd>{act.start_time ? `${hhmm(act.start_time)}–${hhmm(act.end_time)}` : act.schedule_text}</dd>
            <dt>Període</dt><dd>{act.start_date && fmtDate(act.start_date)} – {act.end_date && fmtDate(act.end_date)}</dd>
            {act.groups && <><dt>Grups</dt><dd>{act.groups}</dd></>}
            {act.price_month != null && <><dt>Preu</dt><dd>{act.price_month} €/mes</dd></>}
          </dl>
        </div>
        <div className="card">
          <h3>Monitors</h3>
          {act.activity_monitors?.length ? (
            <ul className="plain">
              {act.activity_monitors.map((m) => (
                <li key={m.monitors.id}>
                  <span>{m.monitors.full_name}</span>
                  {canAct ? (
                    <>
                      <select className="small" value={m.role} onChange={(e) => setRole(m.monitors.id, e.target.value)}>
                        <option value="titular">titular</option><option value="suport">suport</option><option value="substitut">substitut</option>
                      </select>
                      <button className="small" onClick={() => unassign(m.monitors.id)}>Treure</button>
                    </>
                  ) : <span className="tag">{m.role}</span>}
                </li>
              ))}
            </ul>
          ) : <p className="muted">Cap monitor assignat.</p>}
          {canAct && (
            <div className="row">
              <select value={addMon} onChange={(e) => setAddMon(e.target.value)}>
                <option value="">Afegir monitor…</option>
                {monitors.filter((m) => !assigned.has(m.id) && m.status !== 'baixa').map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
              </select>
              <button onClick={assign} disabled={!addMon}>Afegir</button>
            </div>
          )}
        </div>
      </div>

      <div className="section-head">
        <h2>Alumnes inscrits ({activeEnr.length})</h2>
        {canEnr && <button className="primary" onClick={() => setShowEnroll(true)}>+ Inscriure alumne</button>}
      </div>
      {enr.length === 0 ? <Empty>Encara no hi ha alumnes inscrits.</Empty> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Cognoms</th><th>Nom</th><th>Curs</th><th>Dies</th><th>Telèfons</th><th>Alta</th><th>Baixa</th>{canEnr && <th />}</tr></thead>
            <tbody>
              {enr.map((e) => (
                <tr key={e.id} className={e.end_date && e.end_date < today ? 'dim' : ''}>
                  <td><strong>{e.students?.last_name}</strong></td>
                  <td>{e.students?.first_name}</td>
                  <td>{e.students?.grade}</td>
                  <td>{e.weekdays ? weekdaysText(e.weekdays) : 'Tots'}</td>
                  <td>{e.students?.phones}</td>
                  <td>{fmtDate(e.start_date)}</td>
                  <td>{e.end_date && <span className="tag bad">{fmtDate(e.end_date)}</span>}</td>
                  {canEnr && <td className="actions">{!e.end_date && <button className="small" onClick={() => unenroll(e)}>Donar de baixa</button>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="section-head">
        <h2>Assistència · {MONTHS[mo - 1]} {y}</h2>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </div>
      {sessions.length === 0 ? <Empty>No s'ha passat llista cap dia d'aquest mes.</Empty> : (
        <div className="table-wrap">
          <table className="grid">
            <thead>
              <tr><th>Alumne</th>{sessions.map((s) => (
                <th key={s.id}><Link to={`/assistencia/${act.id}/${s.date}`}>{s.date.slice(8)}/{s.date.slice(5, 7)}</Link></th>
              ))}<th>Total</th></tr>
            </thead>
            <tbody>
              {enr.map((e) => {
                const total = sessions.filter((s) => grid.get(s.id + e.student_id) === 'P').length
                return (
                  <tr key={e.id}>
                    <td>{e.students?.last_name}, {e.students?.first_name}</td>
                    {sessions.map((s) => {
                      const st = s.cancelled ? '–' : grid.get(s.id + e.student_id) ?? ''
                      return <td key={s.id} className={'cell s-' + st}>{st === 'P' ? 'X' : st}</td>
                    })}
                    <td><strong>{total}</strong></td>
                  </tr>
                )
              })}
              <tr className="totals">
                <td>Total assistents</td>
                {sessions.map((s) => <td key={s.id}>{att.filter((a) => a.session_id === s.id && a.status === 'P').length}</td>)}
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {showEnroll && <EnrollModal activity={act} enrolled={new Set(enr.map((e) => e.student_id))}
        onClose={() => setShowEnroll(false)} onSaved={() => { setShowEnroll(false); load() }} />}
    </div>
  )
}

function EnrollModal({ activity, enrolled, onClose, onSaved }: { activity: Activity; enrolled: Set<string>; onClose: () => void; onSaved: () => void }) {
  const [students, setStudents] = useState<Student[]>([])
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [studentId, setStudentId] = useState('')
  const [q, setQ] = useState('')
  const [nw, setNw] = useState({ first_name: '', last_name: '', grade: '', phones: '', guardian_name: '', allergies: '' })
  const [weekdays, setWeekdays] = useState<number[]>(activity.weekdays)
  const [startDate, setStartDate] = useState(toISO(new Date()))
  const [billing, setBilling] = useState('mensual')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('students').select('*').eq('school_id', activity.school_id).order('last_name')
      .then(({ data }) => setStudents(((data ?? []) as Student[]).filter((s) => !enrolled.has(s.id))))
  }, [])

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault(); setError(null)
    let sid = studentId
    if (mode === 'new') {
      const { data, error } = await supabase.from('students').insert({ ...nw, school_id: activity.school_id }).select('id').single()
      if (error) return setError(error.message)
      sid = data.id
    }
    if (!sid) return setError('Tria un alumne')
    const sameDays = weekdays.length === activity.weekdays.length && weekdays.every((d) => activity.weekdays.includes(d))
    const { error } = await supabase.from('enrollments').insert({ activity_id: activity.id, student_id: sid, start_date: startDate, weekdays: sameDays ? null : weekdays, billing_mode: billing })
    if (error) setError(error.message); else onSaved()
  }

  const filtered = students.filter((s) => `${s.first_name} ${s.last_name}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <Modal title={`Inscriure a ${activity.name}`} onClose={onClose} wide>
      <div className="tabs">
        <button className={mode === 'existing' ? 'on' : ''} onClick={() => setMode('existing')}>Alumne existent</button>
        <button className={mode === 'new' ? 'on' : ''} onClick={() => setMode('new')}>Alumne nou</button>
      </div>
      <form onSubmit={save} className="form-grid">
        {mode === 'existing' ? (
          <label className="full"><span>Alumne de {activity.schools?.name}</span>
            <input placeholder="Cerca…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select size={6} value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              {filtered.map((s) => <option key={s.id} value={s.id}>{s.last_name}, {s.first_name} {s.grade && `(${s.grade})`}</option>)}
            </select>
          </label>
        ) : (
          <>
            <label><span>Nom *</span><input required value={nw.first_name} onChange={(e) => setNw({ ...nw, first_name: e.target.value })} /></label>
            <label><span>Cognoms</span><input value={nw.last_name} onChange={(e) => setNw({ ...nw, last_name: e.target.value })} /></label>
            <label><span>Curs</span><input value={nw.grade} onChange={(e) => setNw({ ...nw, grade: e.target.value })} /></label>
            <label><span>Telèfons</span><input value={nw.phones} onChange={(e) => setNw({ ...nw, phones: e.target.value })} /></label>
            <label><span>Pare/mare/tutor</span><input value={nw.guardian_name} onChange={(e) => setNw({ ...nw, guardian_name: e.target.value })} /></label>
            <label><span>Al·lèrgies / salut</span><input value={nw.allergies} onChange={(e) => setNw({ ...nw, allergies: e.target.value })} /></label>
          </>
        )}
        <label className="full"><span>Dies que hi va</span><WeekdayPicker value={weekdays} onChange={setWeekdays} /></label>
        <label><span>Data d'alta</span><input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
        <label><span>Cobrament</span>
          <select value={billing} onChange={(e) => setBilling(e.target.value)}>
            <option value="mensual">Quota mensual</option><option value="esporadic">Esporàdic (per dia assistit)</option><option value="gratuit">No es cobra</option>
          </select></label>
        <ErrorMsg error={error} />
        <div className="form-actions full"><span style={{ flex: 1 }} /><button type="button" onClick={onClose}>Cancel·lar</button><button className="primary">Inscriure</button></div>
      </form>
    </Modal>
  )
}
