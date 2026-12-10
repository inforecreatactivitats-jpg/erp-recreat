import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Empty, ErrorMsg, Modal, WeekdayPicker } from './ui'

export type FieldType = 'text' | 'email' | 'tel' | 'date' | 'time' | 'number' | 'textarea' | 'checkbox' | 'select' | 'weekdays'
export interface Field {
  key: string
  label: string
  type?: FieldType
  required?: boolean
  options?: { value: string; label: string }[]
  full?: boolean
  help?: string
}
export interface Column<T> {
  label: string
  render: (row: T) => ReactNode
  className?: string
}

interface Props<T extends { id: string }> {
  title: string
  table: string
  select?: string
  module: string
  fields: Field[]
  columns: Column<T>[]
  orderBy?: string
  ascending?: boolean
  search?: (row: T) => string
  filters?: ReactNode
  applyFilters?: (row: T) => boolean
  defaults?: Record<string, unknown>
  onRowClick?: (row: T) => void
  reloadKey?: number
  newLabel?: string
}

export default function CrudPage<T extends { id: string }>(p: Props<T>) {
  const { can } = useAuth()
  const [rows, setRows] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null)
  const canWrite = can(p.module, 'write')

  const load = async () => {
    setLoading(true)
    const { data, error } = await supabase.from(p.table).select(p.select ?? '*').order(p.orderBy ?? 'created_at', { ascending: p.ascending ?? true })
    if (error) setError(error.message)
    setRows((data ?? []) as unknown as T[])
    setLoading(false)
  }
  useEffect(() => { load() }, [p.table, p.reloadKey])

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return rows.filter((r) => (!p.applyFilters || p.applyFilters(r)) && (!needle || (p.search ? p.search(r) : JSON.stringify(r)).toLowerCase().includes(needle)))
  }, [rows, q, p.applyFilters])

  return (
    <div>
      <div className="page-head">
        <h1>{p.title}</h1>
        {canWrite && <button className="primary" onClick={() => setEditing({ ...(p.defaults ?? {}) })}>{p.newLabel ?? '+ Nou'}</button>}
      </div>
      <div className="toolbar">
        <input className="search" placeholder="Cerca…" value={q} onChange={(e) => setQ(e.target.value)} />
        {p.filters}
        <span className="muted">{visible.length} registres</span>
      </div>
      <ErrorMsg error={error} />
      {loading ? <Empty>Carregant…</Empty> : visible.length === 0 ? <Empty>No hi ha cap registre.</Empty> : (
        <div className="table-wrap">
          <table>
            <thead><tr>{p.columns.map((c) => <th key={c.label}>{c.label}</th>)}{canWrite && <th />}</tr></thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id} className={p.onRowClick ? 'clickable' : ''} onClick={() => p.onRowClick?.(r)}>
                  {p.columns.map((c) => <td key={c.label} className={c.className}>{c.render(r)}</td>)}
                  {canWrite && (
                    <td className="actions">
                      <button className="small" onClick={(e) => { e.stopPropagation(); setEditing({ ...r }) }}>Editar</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <EntityForm table={p.table} fields={p.fields} value={editing} title={editing.id ? `Editar · ${p.title}` : `Nou · ${p.title}`}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />
      )}
    </div>
  )
}

export function EntityForm({ table, fields, value, title, onClose, onSaved }: {
  table: string; fields: Field[]; value: Record<string, unknown>; title: string; onClose: () => void; onSaved: () => void
}) {
  const [v, setV] = useState<Record<string, unknown>>(value)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const set = (k: string, x: unknown) => setV((o) => ({ ...o, [k]: x }))

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true); setError(null)
    const payload: Record<string, unknown> = {}
    for (const f of fields) {
      let x = v[f.key]
      if (x === '' || x === undefined) x = f.type === 'checkbox' ? false : f.type === 'weekdays' ? [] : null
      payload[f.key] = x
    }
    const res = v.id
      ? await supabase.from(table).update(payload).eq('id', v.id as string)
      : await supabase.from(table).insert(payload)
    setSaving(false)
    if (res.error) setError(res.error.message)
    else onSaved()
  }

  const remove = async () => {
    if (!confirm('Segur que vols esborrar aquest registre?')) return
    const { error } = await supabase.from(table).delete().eq('id', v.id as string)
    if (error) setError(error.message.includes('foreign key') ? 'No es pot esborrar perquè té dades relacionades. Pots marcar-lo com a inactiu.' : error.message)
    else onSaved()
  }

  return (
    <Modal title={title} onClose={onClose} wide={fields.length > 6}>
      <form onSubmit={save} className="form-grid">
        {fields.map((f) => (
          <label key={f.key} className={f.full || f.type === 'textarea' ? 'full' : ''}>
            <span>{f.label}{f.required && ' *'}</span>
            {f.type === 'textarea' ? (
              <textarea value={(v[f.key] as string) ?? ''} onChange={(e) => set(f.key, e.target.value)} rows={3} />
            ) : f.type === 'checkbox' ? (
              <input type="checkbox" checked={!!v[f.key]} onChange={(e) => set(f.key, e.target.checked)} />
            ) : f.type === 'select' ? (
              <select value={(v[f.key] as string) ?? ''} required={f.required} onChange={(e) => set(f.key, e.target.value)}>
                <option value="">—</option>
                {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : f.type === 'weekdays' ? (
              <WeekdayPicker value={(v[f.key] as number[]) ?? []} onChange={(x) => set(f.key, x)} />
            ) : (
              <input type={f.type ?? 'text'} required={f.required} value={(v[f.key] as string) ?? ''}
                step={f.type === 'number' ? '0.01' : undefined}
                onChange={(e) => set(f.key, e.target.value)} />
            )}
            {f.help && <small className="muted">{f.help}</small>}
          </label>
        ))}
        <ErrorMsg error={error} />
        <div className="form-actions full">
          {!!v.id && <button type="button" className="danger" onClick={remove}>Esborrar</button>}
          <span style={{ flex: 1 }} />
          <button type="button" onClick={onClose}>Cancel·lar</button>
          <button className="primary" disabled={saving}>{saving ? 'Desant…' : 'Desar'}</button>
        </div>
      </form>
    </Modal>
  )
}
