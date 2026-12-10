import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { CRITERIA, SCORE_MAX, fmtDate, toISO } from '../lib/constants'
import { useActivityOptions, useMonitors, useProfiles } from '../lib/hooks'
import { Empty, ErrorMsg, Modal } from '../components/ui'

export interface Visit {
  id: string; monitor_id: string; activity_id: string | null; visitor_id: string | null; date: string
  status: string; scores: Record<string, number>; strengths: string | null; improvements: string | null; notes: string | null
  monitors?: { full_name: string }; activities?: { name: string; schools: { name: string } } | null
}

export const avgScore = (s: Record<string, number>) => {
  const v = Object.values(s ?? {}).filter((x) => typeof x === 'number' && !isNaN(x))
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
}
const fmtAvg = (n: number | null) => (n == null ? '—' : n.toFixed(1))
const tone = (n: number | null) => (n == null ? '' : n >= SCORE_MAX * 0.75 ? 'ok' : n >= SCORE_MAX * 0.5 ? 'warn' : 'bad')

export function VisitForm({ value, onClose, onSaved }: { value: Partial<Visit>; onClose: () => void; onSaved: () => void }) {
  const monitors = useMonitors()
  const acts = useActivityOptions()
  const staff = useProfiles()
  const { profile } = useAuth()
  const [v, setV] = useState<Partial<Visit>>({ date: toISO(new Date()), status: 'feta', scores: {}, visitor_id: profile?.id, ...value })
  const [error, setError] = useState<string | null>(null)
  const [monActs, setMonActs] = useState<string[]>([])
  const set = (k: keyof Visit, x: unknown) => setV((o) => ({ ...o, [k]: x }))

  useEffect(() => {
    if (!v.monitor_id) return
    supabase.from('activity_monitors').select('activity_id').eq('monitor_id', v.monitor_id).then(({ data }) => setMonActs((data ?? []).map((r) => r.activity_id)))
  }, [v.monitor_id])
  const actOpts = monActs.length ? acts.filter((a) => monActs.includes(a.id)) : acts

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const payload = {
      monitor_id: v.monitor_id, activity_id: v.activity_id || null, visitor_id: v.visitor_id || null, date: v.date, status: v.status,
      scores: v.scores ?? {}, strengths: v.strengths || null, improvements: v.improvements || null, notes: v.notes || null,
    }
    const res = v.id ? await supabase.from('visits').update(payload).eq('id', v.id) : await supabase.from('visits').insert(payload)
    if (res.error) setError(res.error.message)
    else onSaved()
  }
  const remove = async () => {
    if (!confirm('Segur que vols esborrar aquesta visita?')) return
    const { error } = await supabase.from('visits').delete().eq('id', v.id!)
    if (error) setError(error.message); else onSaved()
  }

  return (
    <Modal title={v.id ? 'Editar visita' : 'Nova visita'} onClose={onClose} wide>
      <form onSubmit={save} className="form-grid">
        <label><span>Monitor *</span>
          <select required value={v.monitor_id ?? ''} onChange={(e) => set('monitor_id', e.target.value)}>
            <option value="">—</option>{monitors.filter((m) => m.status !== 'baixa').map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
          </select></label>
        <label><span>Activitat</span>
          <select value={v.activity_id ?? ''} onChange={(e) => set('activity_id', e.target.value)}>
            <option value="">—</option>{actOpts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select></label>
        <label><span>Data *</span><input type="date" required value={v.date ?? ''} onChange={(e) => set('date', e.target.value)} /></label>
        <label><span>Estat</span>
          <select value={v.status} onChange={(e) => set('status', e.target.value)}>
            <option value="programada">Programada</option><option value="feta">Feta</option><option value="cancel·lada">Cancel·lada</option>
          </select></label>
        <label><span>Qui la fa</span>
          <select value={v.visitor_id ?? ''} onChange={(e) => set('visitor_id', e.target.value)}>
            <option value="">—</option>{staff.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}
          </select></label>
        {v.status === 'feta' && (
          <div className="full">
            <span className="muted">Puntuació de 0 a {SCORE_MAX} (deixa en blanc el que no s'hagi pogut valorar). Mitjana: <strong>{fmtAvg(avgScore(v.scores ?? {}))}</strong></span>
            <div className="criteria">
              {CRITERIA.map((c) => (
                <label key={c.key}><span>{c.label}</span>
                  <input type="number" min={0} max={SCORE_MAX} step={0.5} value={v.scores?.[c.key] ?? ''}
                    onChange={(e) => {
                      const s = { ...(v.scores ?? {}) }
                      if (e.target.value === '') delete s[c.key]; else s[c.key] = Number(e.target.value)
                      set('scores', s)
                    }} /></label>
              ))}
            </div>
          </div>
        )}
        <label className="full"><span>Punts forts</span><textarea rows={2} value={v.strengths ?? ''} onChange={(e) => set('strengths', e.target.value)} /></label>
        <label className="full"><span>Aspectes a millorar</span><textarea rows={2} value={v.improvements ?? ''} onChange={(e) => set('improvements', e.target.value)} /></label>
        <label className="full"><span>Observacions</span><textarea rows={2} value={v.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></label>
        <ErrorMsg error={error} />
        <div className="form-actions full">
          {v.id && <button type="button" className="danger" onClick={remove}>Esborrar</button>}
          <span style={{ flex: 1 }} />
          <button type="button" onClick={onClose}>Cancel·lar</button>
          <button className="primary">Desar</button>
        </div>
      </form>
    </Modal>
  )
}

export function VisitsTable({ rows, onEdit, showMonitor = true }: { rows: Visit[]; onEdit?: (v: Visit) => void; showMonitor?: boolean }) {
  if (!rows.length) return <Empty>No hi ha visites.</Empty>
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>Data</th>{showMonitor && <th>Monitor</th>}<th>Activitat</th><th>Estat</th><th>Mitjana</th><th>Comentaris</th></tr></thead>
      <tbody>{rows.map((v) => {
        const a = avgScore(v.scores)
        return (
          <tr key={v.id} className={onEdit ? 'clickable' : ''} onClick={() => onEdit?.(v)}>
            <td>{fmtDate(v.date)}</td>
            {showMonitor && <td><Link to={`/monitors/${v.monitor_id}`} onClick={(e) => e.stopPropagation()}>{v.monitors?.full_name}</Link></td>}
            <td>{v.activities ? `${v.activities.schools?.name} · ${v.activities.name}` : ''}</td>
            <td><span className={'tag ' + (v.status === 'feta' ? 'ok' : v.status === 'programada' ? 'warn' : '')}>{v.status}</span></td>
            <td>{v.status === 'feta' && <span className={'tag ' + tone(a)}>{fmtAvg(a)}</span>}</td>
            <td className="small-text">{[v.strengths, v.improvements].filter(Boolean).join(' · ').slice(0, 140)}</td>
          </tr>
        )
      })}</tbody>
    </table></div>
  )
}

export const VISIT_SELECT = '*, monitors(full_name), activities(name, schools(name))'

export default function Visits() {
  const { can } = useAuth()
  const [rows, setRows] = useState<Visit[]>([])
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'llista' | 'resum'>('llista')
  const [editing, setEditing] = useState<Partial<Visit> | null>(null)
  const [q, setQ] = useState('')
  const monitors = useMonitors()
  const canWrite = can('visites', 'write')

  const load = () => supabase.from('visits').select(VISIT_SELECT).order('date', { ascending: false }).then(({ data, error }) => {
    if (error) setError(error.message)
    setRows((data ?? []) as unknown as Visit[])
  })
  useEffect(() => { load() }, [])

  const filtered = rows.filter((r) => !q || `${r.monitors?.full_name} ${r.activities?.name} ${r.activities?.schools?.name}`.toLowerCase().includes(q.toLowerCase()))

  const summary = useMemo(() => monitors.filter((m) => m.status === 'actiu').map((m) => {
    const vs = rows.filter((r) => r.monitor_id === m.id && r.status === 'feta')
    const per: Record<string, number | null> = {}
    for (const c of CRITERIA) {
      const vals = vs.map((v) => v.scores?.[c.key]).filter((x): x is number => typeof x === 'number')
      per[c.key] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
    }
    const avgs = vs.map((v) => avgScore(v.scores)).filter((x): x is number => x != null)
    const next = rows.filter((r) => r.monitor_id === m.id && r.status === 'programada').sort((a, b) => a.date.localeCompare(b.date))[0]
    return { m, n: vs.length, avg: avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null, per, last: vs[0]?.date, next: next?.date }
  }).filter((x) => !q || x.m.full_name.toLowerCase().includes(q.toLowerCase())), [rows, monitors, q])

  return (
    <div>
      <div className="page-head">
        <h1>Visites i avaluacions</h1>
        {canWrite && <button className="primary" onClick={() => setEditing({})}>+ Nova visita</button>}
      </div>
      <div className="toolbar">
        <div className="tabs">
          <button className={tab === 'llista' ? 'on' : ''} onClick={() => setTab('llista')}>Visites</button>
          <button className={tab === 'resum' ? 'on' : ''} onClick={() => setTab('resum')}>Resum per monitor</button>
        </div>
        <input className="search" placeholder="Cerca monitor o activitat…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <ErrorMsg error={error} />
      {tab === 'llista' ? <VisitsTable rows={filtered} onEdit={canWrite ? setEditing : undefined} /> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Monitor</th><th>Visites</th><th>Mitjana</th><th>Última</th><th>Propera</th>
            {CRITERIA.map((c) => <th key={c.key} title={c.label} className="small-text">{c.label.split(' ')[0]}</th>)}</tr></thead>
          <tbody>{summary.map((s) => (
            <tr key={s.m.id} className={s.n === 0 ? 'muted-row' : ''}>
              <td><Link to={`/monitors/${s.m.id}`}>{s.m.full_name}</Link></td>
              <td>{s.n || <span className="tag warn">Cap</span>}</td>
              <td><span className={'tag ' + tone(s.avg)}>{fmtAvg(s.avg)}</span></td>
              <td>{s.last && fmtDate(s.last)}</td>
              <td>{s.next && fmtDate(s.next)}</td>
              {CRITERIA.map((c) => <td key={c.key} className={'num ' + tone(s.per[c.key])}>{fmtAvg(s.per[c.key])}</td>)}
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {editing && <VisitForm value={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </div>
  )
}
