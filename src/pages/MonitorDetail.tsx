import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { DOC_KINDS, REQUIRED_DOCS, fmtDate, hhmm } from '../lib/constants'
import { eur } from '../lib/hooks'
import type { Monitor } from '../lib/types'
import { Empty, ErrorMsg, Modal, weekdaysText } from '../components/ui'
import { VISIT_SELECT, VisitForm, VisitsTable, type Visit } from './Visits'

interface Doc {
  id: string; monitor_id: string; kind: string; title: string; file_path: string | null
  signed: boolean; signed_at: string | null; expires_at: string | null; notes: string | null
}
interface Assign {
  activity_id: string; role: string; hourly_rate: number | null
  activities: { id: string; name: string; weekdays: number[]; start_time: string | null; end_time: string | null; schools: { name: string } }
}

export default function MonitorDetail() {
  const { id } = useParams()
  const { can } = useAuth()
  const [m, setM] = useState<Monitor | null>(null)
  const [docs, setDocs] = useState<Doc[]>([])
  const [assign, setAssign] = useState<Assign[]>([])
  const [visits, setVisits] = useState<Visit[]>([])
  const [error, setError] = useState<string | null>(null)
  const [docEdit, setDocEdit] = useState<Partial<Doc> | null>(null)
  const [visitEdit, setVisitEdit] = useState<Partial<Visit> | null>(null)
  const canWrite = can('monitors', 'write')

  const load = async () => {
    const [a, b, c, d] = await Promise.all([
      supabase.from('monitors').select('*').eq('id', id!).single(),
      supabase.from('monitor_documents').select('*').eq('monitor_id', id!).order('created_at'),
      supabase.from('activity_monitors').select('activity_id,role,hourly_rate,activities(id,name,weekdays,start_time,end_time,schools(name))').eq('monitor_id', id!),
      can('visites') ? supabase.from('visits').select(VISIT_SELECT).eq('monitor_id', id!).order('date', { ascending: false }) : Promise.resolve({ data: [], error: null }),
    ])
    setError(a.error?.message ?? b.error?.message ?? c.error?.message ?? null)
    setM(a.data as Monitor)
    setDocs((b.data ?? []) as Doc[])
    setAssign((c.data ?? []) as unknown as Assign[])
    setVisits((d.data ?? []) as unknown as Visit[])
  }
  useEffect(() => { load() }, [id])

  const openDoc = async (path: string) => {
    const { data, error } = await supabase.storage.from('documents').createSignedUrl(path, 120)
    if (error) setError(error.message); else window.open(data.signedUrl, '_blank')
  }
  const setRate = async (a: Assign, val: string) => {
    await supabase.from('activity_monitors').update({ hourly_rate: val === '' ? null : Number(val) }).eq('activity_id', a.activity_id).eq('monitor_id', id!)
    load()
  }

  if (!m) return <Empty>{error ?? 'Carregant…'}</Empty>
  const missing = REQUIRED_DOCS.filter((k) => !docs.some((d) => d.kind === k && d.signed))

  return (
    <div>
      <div className="page-head">
        <div><Link to="/monitors" className="muted">← Monitors</Link><h1>{m.full_name}</h1>
          <div className="muted">{[m.email, m.phone, m.zone].filter(Boolean).join(' · ')}</div></div>
        <span className={'tag ' + (m.status === 'actiu' ? 'ok' : m.status === 'baixa' ? 'bad' : 'warn')}>{m.status}</span>
      </div>
      <ErrorMsg error={error} />

      <div className="cards">
        <div className="card">
          <h3>Dades</h3>
          <dl className="dl">
            <dt>DNI/NIE</dt><dd>{m.dni}</dd>
            <dt>Naixement</dt><dd>{m.birth_date && fmtDate(m.birth_date)}</dd>
            <dt>Núm. SS</dt><dd>{m.ss_number}</dd>
            <dt>IBAN</dt><dd>{m.iban}</dd>
            <dt>Alta</dt><dd>{m.start_date && fmtDate(m.start_date)}</dd>
            <dt>Pagament</dt><dd>{m.pay_mode} {m.hourly_rate ? `· ${eur(m.hourly_rate)}/h` : ''}</dd>
            <dt>Adreça</dt><dd>{m.address}</dd>
          </dl>
          {m.notes && <p className="muted">{m.notes}</p>}
          <p className="muted">Per editar aquestes dades, fes clic a «Editar» a la llista de monitors.</p>
        </div>
        <div className="card">
          <h3>Activitats</h3>
          {assign.length === 0 ? <p className="muted">Sense activitats assignades.</p> : (
            <ul className="list">{assign.map((a) => (
              <li key={a.activity_id} className="list-item">
                <div><Link to={`/activitats/${a.activities.id}`}><strong>{a.activities.schools?.name}</strong> · {a.activities.name}</Link>
                  <div className="muted">{weekdaysText(a.activities.weekdays)} {hhmm(a.activities.start_time)}–{hhmm(a.activities.end_time)} · {a.role}</div></div>
                {can('nomines', 'write') && (
                  <label className="inline">€/h <input type="number" step="0.5" className="tiny" defaultValue={a.hourly_rate ?? ''}
                    placeholder={m.hourly_rate ? String(m.hourly_rate) : ''} onBlur={(e) => setRate(a, e.target.value)} /></label>
                )}
              </li>
            ))}</ul>
          )}
        </div>
      </div>

      <div className="section-head">
        <h2>Documents</h2>
        {canWrite && <button className="primary small" onClick={() => setDocEdit({ kind: 'contracte', title: 'Contracte 2026-27', signed: false })}>+ Document</button>}
      </div>
      {missing.length > 0 && <div className="tag warn">Falten signats: {missing.map((k) => DOC_KINDS[k]).join(', ')}</div>}
      {docs.length === 0 ? <Empty>No hi ha documents.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Tipus</th><th>Document</th><th>Signat</th><th>Caduca</th><th>Fitxer</th>{canWrite && <th />}</tr></thead>
          <tbody>{docs.map((d) => (
            <tr key={d.id}>
              <td>{DOC_KINDS[d.kind] ?? d.kind}</td>
              <td>{d.title}{d.notes && <div className="muted">{d.notes}</div>}</td>
              <td>{d.signed ? <span className="tag ok">Sí{d.signed_at ? ` · ${fmtDate(d.signed_at)}` : ''}</span> : <span className="tag warn">Pendent</span>}</td>
              <td>{d.expires_at && <span className={d.expires_at < new Date().toISOString().slice(0, 10) ? 'tag bad' : ''}>{fmtDate(d.expires_at)}</span>}</td>
              <td>{d.file_path && <button className="link" onClick={() => openDoc(d.file_path!)}>Obrir</button>}</td>
              {canWrite && <td className="actions"><button className="small" onClick={() => setDocEdit(d)}>Editar</button></td>}
            </tr>
          ))}</tbody>
        </table></div>
      )}

      {can('visites') && (
        <>
          <div className="section-head">
            <h2>Visites i avaluacions</h2>
            {can('visites', 'write') && <button className="primary small" onClick={() => setVisitEdit({ monitor_id: m.id })}>+ Visita</button>}
          </div>
          <VisitsTable rows={visits} showMonitor={false} onEdit={can('visites', 'write') ? setVisitEdit : undefined} />
        </>
      )}

      {docEdit && <DocForm monitorId={m.id} value={docEdit} onClose={() => setDocEdit(null)} onSaved={() => { setDocEdit(null); load() }} />}
      {visitEdit && <VisitForm value={visitEdit} onClose={() => setVisitEdit(null)} onSaved={() => { setVisitEdit(null); load() }} />}
    </div>
  )
}

function DocForm({ monitorId, value, onClose, onSaved }: { monitorId: string; value: Partial<Doc>; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState<Partial<Doc>>(value)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const set = (k: keyof Doc, x: unknown) => setV((o) => ({ ...o, [k]: x }))

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true); setError(null)
    let file_path = v.file_path ?? null
    if (file) {
      const safe = file.name.normalize('NFD').replace(/[^\w.-]+/g, '_')
      const path = `${monitorId}/${Date.now()}_${safe}`
      const up = await supabase.storage.from('documents').upload(path, file, { contentType: file.type || undefined })
      if (up.error) { setSaving(false); setError(up.error.message); return }
      if (v.file_path) await supabase.storage.from('documents').remove([v.file_path])
      file_path = path
    }
    const payload = {
      monitor_id: monitorId, kind: v.kind, title: v.title, file_path, signed: !!v.signed,
      signed_at: v.signed_at || null, expires_at: v.expires_at || null, notes: v.notes || null,
    }
    const res = v.id ? await supabase.from('monitor_documents').update(payload).eq('id', v.id) : await supabase.from('monitor_documents').insert(payload)
    setSaving(false)
    if (res.error) setError(res.error.message); else onSaved()
  }
  const remove = async () => {
    if (!confirm('Segur que vols esborrar aquest document?')) return
    if (v.file_path) await supabase.storage.from('documents').remove([v.file_path])
    const { error } = await supabase.from('monitor_documents').delete().eq('id', v.id!)
    if (error) setError(error.message); else onSaved()
  }

  return (
    <Modal title={v.id ? 'Editar document' : 'Nou document'} onClose={onClose}>
      <form onSubmit={save} className="form-grid">
        <label><span>Tipus</span>
          <select value={v.kind} onChange={(e) => set('kind', e.target.value)}>
            {Object.entries(DOC_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></label>
        <label><span>Títol *</span><input required value={v.title ?? ''} onChange={(e) => set('title', e.target.value)} /></label>
        <label className="full"><span>Fitxer (PDF o imatge){v.file_path && ' · ja n\'hi ha un, només cal si el vols substituir'}</span>
          <input type="file" accept=".pdf,image/*,.doc,.docx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        <label><span>Signat</span><input type="checkbox" checked={!!v.signed} onChange={(e) => set('signed', e.target.checked)} /></label>
        <label><span>Data de signatura</span><input type="date" value={v.signed_at ?? ''} onChange={(e) => set('signed_at', e.target.value)} /></label>
        <label><span>Caduca el</span><input type="date" value={v.expires_at ?? ''} onChange={(e) => set('expires_at', e.target.value)} /></label>
        <label className="full"><span>Notes</span><textarea rows={2} value={v.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></label>
        <ErrorMsg error={error} />
        <div className="form-actions full">
          {v.id && <button type="button" className="danger" onClick={remove}>Esborrar</button>}
          <span style={{ flex: 1 }} />
          <button type="button" onClick={onClose}>Cancel·lar</button>
          <button className="primary" disabled={saving}>{saving ? 'Desant…' : 'Desar'}</button>
        </div>
      </form>
    </Modal>
  )
}
