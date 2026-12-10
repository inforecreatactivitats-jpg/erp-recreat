import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { WEEKDAYS_LONG, fmtDate, hhmm, isoDow, toISO } from '../lib/constants'
import type { Activity, Enrollment, Session } from '../lib/types'
import { Empty, ErrorMsg } from '../components/ui'

// Llista d'activitats que toquen un dia concret, amb l'estat de la llista
export function AttendanceDay() {
  const nav = useNavigate()
  const [date, setDate] = useState(toISO(new Date()))
  const [acts, setActs] = useState<Activity[]>([])
  const [done, setDone] = useState<Record<string, Session>>({})
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    const dow = isoDow(new Date(date + 'T12:00'))
    Promise.all([
      supabase.from('activities').select('*, schools(name), activity_monitors(role, monitors(id, full_name))')
        .eq('active', true).contains('weekdays', [dow]).order('start_time'),
      supabase.from('sessions').select('*').eq('date', date),
      supabase.from('closures').select('school_id').eq('date', date),
    ]).then(([a, s, c]) => {
      const list = ((a.data ?? []) as Activity[]).filter((x) => (!x.start_date || x.start_date <= date) && (!x.end_date || x.end_date >= date))
      setActs(list)
      setDone(Object.fromEntries(((s.data ?? []) as Session[]).map((x) => [x.activity_id, x])))
      setClosed(new Set((c.data ?? []).map((x) => x.school_id ?? '*')))
      setLoading(false)
    })
  }, [date])

  const shift = (n: number) => { const d = new Date(date + 'T12:00'); d.setDate(d.getDate() + n); setDate(toISO(d)) }
  const pending = acts.filter((a) => !done[a.id] && !closed.has('*') && !closed.has(a.school_id)).length

  return (
    <div>
      <div className="page-head"><h1>Passar llista</h1></div>
      <div className="toolbar">
        <button onClick={() => shift(-1)}>‹</button>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button onClick={() => shift(1)}>›</button>
        <button onClick={() => setDate(toISO(new Date()))}>Avui</button>
        <strong>{WEEKDAYS_LONG[isoDow(new Date(date + 'T12:00'))]}</strong>
        {!loading && <span className="muted">{acts.length} activitats · {pending} pendents</span>}
      </div>
      {loading ? <Empty>Carregant…</Empty> : acts.length === 0 ? <Empty>No hi ha activitats aquest dia.</Empty> : (
        <div className="list">
          {acts.map((a) => {
            const s = done[a.id]
            const isClosed = closed.has('*') || closed.has(a.school_id)
            return (
              <button key={a.id} className="list-item" onClick={() => nav(`/assistencia/${a.id}/${date}`)}>
                <div>
                  <strong>{a.name}</strong>
                  <div className="muted">{a.schools?.name} · {hhmm(a.start_time)}–{hhmm(a.end_time)} · {a.activity_monitors?.map((m) => m.monitors.full_name).join(', ')}</div>
                </div>
                {isClosed ? <span className="tag">Festiu</span>
                  : s?.cancelled ? <span className="tag">Anul·lada</span>
                  : s ? <span className="tag ok">Llista passada</span>
                  : date <= toISO(new Date()) ? <span className="tag bad">Pendent</span> : <span className="tag">Programada</span>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// Passar llista d'una activitat en una data
export function TakeAttendance() {
  const { activityId, date } = useParams()
  const { profile, can, isMonitor } = useAuth()
  const nav = useNavigate()
  const [act, setAct] = useState<Activity | null>(null)
  const [students, setStudents] = useState<Enrollment[]>([])
  const [marks, setMarks] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState('')
  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    (async () => {
      const { data: a } = await supabase.from('activities').select('*, schools(name), activity_monitors(role, monitors(id, full_name))').eq('id', activityId!).single()
      setAct(a as Activity)
      const dow = isoDow(new Date(date + 'T12:00'))
      const { data: e } = await supabase.from('enrollments').select('*, students(*)').eq('activity_id', activityId!)
        .lte('start_date', date!).or(`end_date.is.null,end_date.gte.${date}`)
      const list = ((e ?? []) as Enrollment[]).filter((x) => !x.weekdays || x.weekdays.includes(dow))
        .sort((x, y) => (x.students?.last_name ?? '').localeCompare(y.students?.last_name ?? ''))
      setStudents(list)
      const { data: s } = await supabase.from('sessions').select('*').eq('activity_id', activityId!).eq('date', date!).maybeSingle()
      setSession(s as Session | null)
      const m: Record<string, string> = Object.fromEntries(list.map((x) => [x.student_id, 'P']))
      if (s) {
        setNotes(s.notes ?? '')
        const { data: at } = await supabase.from('attendance').select('student_id, status').eq('session_id', s.id)
        at?.forEach((r) => { m[r.student_id] = r.status })
      }
      setMarks(m)
    })()
  }, [activityId, date])

  const canEdit = isMonitor || can('assistencia', 'write')

  const save = async (cancelled = false) => {
    setSaving(true); setError(null)
    const { data: s, error } = await supabase.from('sessions').upsert({
      activity_id: activityId, date, cancelled, notes: notes || null,
      monitor_id: profile?.monitor_id ?? session?.monitor_id ?? null, taken_by: profile?.id, taken_at: new Date().toISOString(),
    }, { onConflict: 'activity_id,date' }).select().single()
    if (error) { setSaving(false); return setError(error.message) }
    if (!cancelled) {
      const rows = Object.entries(marks).map(([student_id, status]) => ({ session_id: s.id, student_id, status }))
      const { error: e2 } = await supabase.from('attendance').upsert(rows, { onConflict: 'session_id,student_id' })
      if (e2) { setSaving(false); return setError(e2.message) }
    } else {
      await supabase.from('attendance').delete().eq('session_id', s.id)
    }
    setSession(s as Session); setSaving(false); setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  if (!act) return <Empty>Carregant…</Empty>
  const present = Object.values(marks).filter((x) => x === 'P').length

  return (
    <div className="take">
      <div className="muted"><Link to="/assistencia">Passar llista</Link> / {act.schools?.name}</div>
      <h1>{act.name}</h1>
      <p className="muted">{WEEKDAYS_LONG[isoDow(new Date(date + 'T12:00'))]} {fmtDate(date!)} · {hhmm(act.start_time)}–{hhmm(act.end_time)}
        {session && (session.cancelled ? ' · Anul·lada' : ' · Llista ja passada (pots corregir-la)')}</p>
      <ErrorMsg error={error} />
      {students.length === 0 ? <Empty>No hi ha alumnes inscrits per a aquest dia. {can('alumnes', 'write') && <Link to={`/activitats/${act.id}`}>Inscriure alumnes</Link>}</Empty> : (
        <div className="att-list">
          {students.map((e) => (
            <div key={e.id} className="att-row">
              <div>
                <strong>{e.students?.last_name}, {e.students?.first_name}</strong>
                <div className="muted">{e.students?.grade}{e.students?.allergies && <span className="tag warn"> ⚠ {e.students.allergies}</span>}</div>
              </div>
              <div className="pfj">
                {(['P', 'F', 'J'] as const).map((st) => (
                  <button key={st} disabled={!canEdit} className={'s-' + st + (marks[e.student_id] === st ? ' on' : '')}
                    onClick={() => setMarks({ ...marks, [e.student_id]: st })}>{st === 'P' ? '✓' : st}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <label className="block"><span>Observacions del dia</span>
        <textarea rows={2} value={notes} disabled={!canEdit} onChange={(e) => setNotes(e.target.value)} placeholder="Incidències, material, etc." /></label>
      {canEdit && (
        <div className="sticky-actions">
          <span className="muted">{present} de {students.length} presents</span>
          <span style={{ flex: 1 }} />
          <button onClick={() => { if (confirm('Marcar l\'activitat com a anul·lada aquest dia?')) save(true) }}>No s'ha fet</button>
          <button className="primary" disabled={saving} onClick={() => save(false)}>{saved ? 'Desat ✓' : saving ? 'Desant…' : 'Desar llista'}</button>
        </div>
      )}
      <p><button className="link" onClick={() => nav(-1)}>‹ Tornar</button></p>
    </div>
  )
}
