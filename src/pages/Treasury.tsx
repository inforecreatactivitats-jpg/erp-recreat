import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmtDate, KINDS } from '../lib/constants'
import { MONTHS_COURSE, MONTH_NAMES, currentMonth, downloadCSV, eur, monthLabel, useActivityOptions, useSchools } from '../lib/hooks'
import CrudPage from '../components/CrudPage'
import { Empty, ErrorMsg, Modal } from '../components/ui'

// ── Control de cobraments per escola i mes ───────────────────
interface Charge {
  id: string; school_id: string; month: string; billing_type: string; amount: number; vat_rate: number
  paid: boolean; paid_date: string | null; invoice_ref: string | null; notes: string | null
}

export function Charges() {
  const { can } = useAuth()
  const schools = useSchools()
  const [rows, setRows] = useState<Charge[]>([])
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<Partial<Charge> | null>(null)
  const [zone, setZone] = useState('')
  const [busy, setBusy] = useState(false)
  const canWrite = can('tresoreria', 'write')

  const load = () => supabase.from('school_charges').select('*').then(({ data, error }) => {
    if (error) setError(error.message)
    setRows((data ?? []) as Charge[])
  })
  useEffect(() => { load() }, [])

  const cell = (sid: string, m: string) => rows.find((r) => r.school_id === sid && r.month === m)
  const list = schools.filter((s) => s.active && (!zone || s.zone === zone))
  const zones = [...new Set(schools.map((s) => s.zone).filter(Boolean))] as string[]
  const total = (pred: (r: Charge) => boolean) => rows.filter((r) => list.some((s) => s.id === r.school_id) && pred(r)).reduce((n, r) => n + Number(r.amount), 0)

  // Omple els girs a famílies d'un mes amb la suma calculada de les inscripcions
  const fillFromEnrollments = async (m: string) => {
    if (!confirm(`Calcular els imports de ${monthLabel(m)} per a les escoles amb gir a famílies a partir de les inscripcions? Només s'omplen les caselles buides.`)) return
    setBusy(true)
    const { data, error } = await supabase.rpc('billing_amounts', { p_month: m })
    if (error) { setError(error.message); setBusy(false); return }
    const bySchool = new Map<string, number>()
    for (const r of (data ?? []) as { school_name: string; amount: number }[]) {
      const s = schools.find((x) => x.name === r.school_name)
      if (s) bySchool.set(s.id, (bySchool.get(s.id) ?? 0) + Number(r.amount))
    }
    const ins = schools.filter((s) => (s.billing_type ?? 'gir_families') === 'gir_families' && bySchool.get(s.id) && !cell(s.id, m))
      .map((s) => ({ school_id: s.id, month: m, billing_type: 'gir_families', amount: Math.round(bySchool.get(s.id)! * 100) / 100, vat_rate: s.vat_rate ?? 0 }))
    if (ins.length) { const { error } = await supabase.from('school_charges').insert(ins); if (error) setError(error.message) }
    setBusy(false); load()
  }

  return (
    <div>
      <div className="page-head"><h1>Control de cobraments</h1></div>
      <div className="toolbar">
        <select value={zone} onChange={(e) => setZone(e.target.value)} style={{ width: 'auto' }}>
          <option value="">Totes les zones</option>{zones.map((z) => <option key={z}>{z}</option>)}
        </select>
        <span className="muted">Previst {eur(total(() => true))} · Cobrat {eur(total((r) => r.paid))} · <strong>Pendent {eur(total((r) => !r.paid))}</strong></span>
      </div>
      <ErrorMsg error={error} />
      <div className="table-wrap"><table className="grid-table">
        <thead>
          <tr><th>Escola / entitat</th>{MONTHS_COURSE.map((m) => <th key={m} className="num">{MONTH_NAMES[Number(m.slice(5, 7)) - 1].slice(0, 3)}
            {canWrite && <button className="link tiny-link" disabled={busy} title="Calcula girs des de les inscripcions" onClick={() => fillFromEnrollments(m)}>↻</button>}</th>)}
            <th className="num">Pendent</th></tr>
        </thead>
        <tbody>
          {list.map((s) => {
            const pend = rows.filter((r) => r.school_id === s.id && !r.paid).reduce((n, r) => n + Number(r.amount), 0)
            return (
              <tr key={s.id}>
                <td><strong>{s.name}</strong><div className="muted">{s.billing_type === 'factura' ? 'Factura' : s.billing_type === 'altres' ? 'Altres' : 'Gir famílies'}{s.vat_rate ? ` · IVA ${s.vat_rate}%` : ''}</div></td>
                {MONTHS_COURSE.map((m) => {
                  const c = cell(s.id, m)
                  return (
                    <td key={m} className={'num cell-btn ' + (c ? (c.paid ? 'paid' : 'unpaid') : '')}
                      onClick={() => canWrite && setEditing(c ?? { school_id: s.id, month: m, billing_type: s.billing_type ?? 'gir_families', vat_rate: s.vat_rate ?? 0, amount: 0, paid: false })}>
                      {c ? eur(c.amount) : canWrite ? <span className="muted">+</span> : ''}
                    </td>
                  )
                })}
                <td className="num">{pend ? <strong>{eur(pend)}</strong> : ''}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot><tr><th>Total</th>{MONTHS_COURSE.map((m) => <th key={m} className="num">{eur(total((r) => r.month === m)) }</th>)}<th className="num">{eur(total((r) => !r.paid))}</th></tr></tfoot>
      </table></div>
      <p className="muted">Verd = cobrat · Taronja = pendent. Fes clic a una casella per entrar o marcar un cobrament. El botó ↻ de cada mes calcula els girs a famílies segons les inscripcions.</p>
      {editing && <ChargeForm value={editing} schoolName={schools.find((s) => s.id === editing.school_id)?.name ?? ''}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </div>
  )
}

function ChargeForm({ value, schoolName, onClose, onSaved }: { value: Partial<Charge>; schoolName: string; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState<Partial<Charge>>(value)
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof Charge, x: unknown) => setV((o) => ({ ...o, [k]: x }))
  const base = Number(v.amount ?? 0) / (1 + Number(v.vat_rate ?? 0) / 100)
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const payload = { school_id: v.school_id, month: v.month, billing_type: v.billing_type, amount: Number(v.amount || 0), vat_rate: Number(v.vat_rate || 0),
      paid: !!v.paid, paid_date: v.paid ? v.paid_date || new Date().toISOString().slice(0, 10) : null, invoice_ref: v.invoice_ref || null, notes: v.notes || null }
    const res = v.id ? await supabase.from('school_charges').update(payload).eq('id', v.id) : await supabase.from('school_charges').insert(payload)
    if (res.error) setError(res.error.message); else onSaved()
  }
  const remove = async () => {
    const { error } = await supabase.from('school_charges').delete().eq('id', v.id!)
    if (error) setError(error.message); else onSaved()
  }
  return (
    <Modal title={`${schoolName} · ${monthLabel(v.month!)}`} onClose={onClose}>
      <form onSubmit={save} className="form-grid">
        <label><span>Tipus</span><select value={v.billing_type} onChange={(e) => set('billing_type', e.target.value)}>
          <option value="gir_families">Gir a famílies</option><option value="factura">Factura</option><option value="altres">Altres</option></select></label>
        <label><span>Import total (IVA inclòs) €</span><input type="number" step="0.01" required value={v.amount ?? ''} onChange={(e) => set('amount', e.target.value)} /></label>
        <label><span>% IVA</span><input type="number" step="0.01" value={v.vat_rate ?? 0} onChange={(e) => set('vat_rate', e.target.value)} /></label>
        <label><span>Base · IVA</span><input disabled value={`${eur(base)} · ${eur(Number(v.amount ?? 0) - base)}`} /></label>
        <label><span>Núm. factura / remesa</span><input value={v.invoice_ref ?? ''} onChange={(e) => set('invoice_ref', e.target.value)} /></label>
        <label><span>Cobrat</span><input type="checkbox" checked={!!v.paid} onChange={(e) => set('paid', e.target.checked)} /></label>
        {v.paid && <label><span>Data de cobrament</span><input type="date" value={v.paid_date ?? ''} onChange={(e) => set('paid_date', e.target.value)} /></label>}
        <label className="full"><span>Notes</span><textarea rows={2} value={v.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></label>
        <ErrorMsg error={error} />
        <div className="form-actions full">
          {v.id && <button type="button" className="danger" onClick={remove}>Esborrar</button>}
          <span style={{ flex: 1 }} /><button type="button" onClick={onClose}>Cancel·lar</button><button className="primary">Desar</button>
        </div>
      </form>
    </Modal>
  )
}

// ── Imports a girar (quotes i acollides) ─────────────────────
interface Bill {
  enrollment_id: string; student_id: string; student_name: string; grade: string | null; phones: string | null; school_name: string
  activity_id: string; activity_name: string; kind: string; billing_mode: string; days_attended: number; unit_price: number | null; amount: number
}

export function Billing() {
  const [month, setMonth] = useState(currentMonth())
  const [rows, setRows] = useState<Bill[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [school, setSchool] = useState('')
  const [kind, setKind] = useState('')

  useEffect(() => {
    setLoading(true)
    supabase.rpc('billing_amounts', { p_month: month }).then(({ data, error }) => {
      setError(error?.message ?? null); setRows((data ?? []) as Bill[]); setLoading(false)
    })
  }, [month])

  const visible = rows.filter((r) => (!school || r.school_name === school) && (!kind || r.kind === kind))
  const schoolsList = [...new Set(rows.map((r) => r.school_name))]
  const groups = useMemo(() => {
    const g = new Map<string, Bill[]>()
    for (const r of visible) { const k = `${r.school_name} · ${r.activity_name}`; g.set(k, [...(g.get(k) ?? []), r]) }
    return [...g.entries()]
  }, [visible])
  const total = visible.reduce((n, r) => n + Number(r.amount), 0)
  const noPrice = visible.filter((r) => r.unit_price == null && r.billing_mode !== 'gratuit')

  return (
    <div>
      <div className="page-head"><h1>Imports a girar</h1>
        {visible.length > 0 && <button onClick={() => downloadCSV(`girs_${month.slice(0, 7)}.csv`, [
          ['Escola', 'Activitat', 'Tipus', 'Alumne', 'Curs', 'Telèfons', 'Modalitat', 'Dies assistits', 'Preu', 'Import'],
          ...visible.map((r) => [r.school_name, r.activity_name, KINDS[r.kind] ?? r.kind, r.student_name, r.grade, r.phones, r.billing_mode, r.days_attended, r.unit_price, Number(r.amount)])])}>
          Exportar CSV (Playoff)</button>}
      </div>
      <div className="toolbar">
        <input type="month" value={month.slice(0, 7)} onChange={(e) => setMonth(`${e.target.value}-01`)} style={{ width: 'auto' }} />
        <select value={school} onChange={(e) => setSchool(e.target.value)} style={{ width: 'auto' }}>
          <option value="">Totes les escoles</option>{schoolsList.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={kind} onChange={(e) => setKind(e.target.value)} style={{ width: 'auto' }}>
          <option value="">Tots els tipus</option>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <span className="muted">{visible.length} línies · <strong>{eur(total)}</strong></span>
      </div>
      <ErrorMsg error={error} />
      {noPrice.length > 0 && <div className="tag warn">Hi ha {noPrice.length} inscripcions d'activitats sense preu. Posa el preu mensual (o per dia, per a les acollides esporàdiques) a la fitxa de l'activitat.</div>}
      {loading ? <Empty>Calculant…</Empty> : groups.length === 0 ? <Empty>No hi ha inscripcions actives aquest mes.</Empty> : groups.map(([k, list]) => (
        <div key={k} className="card" style={{ marginBottom: '1rem' }}>
          <div className="section-head" style={{ margin: 0 }}>
            <h2><Link to={`/activitats/${list[0].activity_id}`}>{k}</Link></h2>
            <strong>{eur(list.reduce((n, r) => n + Number(r.amount), 0))}</strong>
          </div>
          <div className="table-wrap"><table>
            <thead><tr><th>Alumne</th><th>Curs</th><th>Modalitat</th><th className="num">Dies</th><th className="num">Preu</th><th className="num">Import</th></tr></thead>
            <tbody>{list.map((r) => (
              <tr key={r.enrollment_id}>
                <td>{r.student_name}</td><td>{r.grade}</td>
                <td>{r.billing_mode === 'esporadic' ? 'Esporàdic' : r.billing_mode === 'gratuit' ? 'No es cobra' : 'Mensual'}</td>
                <td className="num">{r.days_attended}</td>
                <td className="num">{r.unit_price == null ? <span className="tag warn">—</span> : eur(r.unit_price)}</td>
                <td className="num"><strong>{eur(r.amount)}</strong></td>
              </tr>
            ))}</tbody>
          </table></div>
        </div>
      ))}
      <p className="muted">Mensual = quota de l'activitat (o preu especial de la inscripció). Esporàdic = preu per dia × dies amb assistència «Present» del mes.</p>
    </div>
  )
}

// ── Impagats ─────────────────────────────────────────────────
interface Unpaid {
  id: string; registered_at: string; student_name: string; phone: string | null; school_id: string | null; activity_id: string | null
  period: string | null; concept: string | null; payment_method: string | null; reason: string | null
  amount_due: number; return_fees: number; amount_paid: number; status: string
  notice1_at: string | null; notice2_at: string | null; paid_at: string | null; notes: string | null
  schools?: { name: string } | null; activities?: { name: string } | null
}
export function UnpaidPage() {
  const schools = useSchools()
  const acts = useActivityOptions()
  const [status, setStatus] = useState('obert')
  const pending = (r: Unpaid) => Number(r.amount_due) + Number(r.return_fees) - Number(r.amount_paid)
  return (
    <CrudPage<Unpaid>
      title="Impagats" table="unpaid" module="tresoreria" orderBy="registered_at" ascending={false} select="*, schools(name), activities(name)"
      defaults={{ registered_at: new Date().toISOString().slice(0, 10), status: 'pendent', concept: 'Quota mensual', payment_method: 'Domiciliació bancària', reason: 'Rebut retornat', return_fees: 0, amount_paid: 0 }}
      search={(r) => `${r.student_name} ${r.schools?.name} ${r.activities?.name} ${r.period}`}
      filters={<select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto' }}>
        <option value="obert">Pendents i avisats</option><option value="">Tots</option>
        <option value="pendent">Pendent</option><option value="avisat">Avisat</option><option value="pagat">Pagat</option><option value="incobrable">Incobrable</option>
      </select>}
      applyFilters={(r) => !status || (status === 'obert' ? ['pendent', 'avisat'].includes(r.status) : r.status === status)}
      fields={[
        { key: 'student_name', label: 'Alumne *', required: true },
        { key: 'phone', label: 'Telèfon', type: 'tel' },
        { key: 'school_id', label: 'Escola', type: 'select', options: schools.map((s) => ({ value: s.id, label: s.name })) },
        { key: 'activity_id', label: 'Activitat', type: 'select', options: acts.map((a) => ({ value: a.id, label: a.label })) },
        { key: 'registered_at', label: 'Data registre', type: 'date' },
        { key: 'period', label: 'Període', help: 'Ex.: Octubre 2026' },
        { key: 'concept', label: 'Concepte' },
        { key: 'payment_method', label: 'Forma de pagament' },
        { key: 'reason', label: 'Motiu' },
        { key: 'amount_due', label: 'Import degut (€)', type: 'number', required: true },
        { key: 'return_fees', label: 'Despeses devolució (€)', type: 'number' },
        { key: 'amount_paid', label: 'Import pagat (€)', type: 'number' },
        { key: 'status', label: 'Estat', type: 'select', options: [
          { value: 'pendent', label: 'Pendent' }, { value: 'avisat', label: 'Avisat' }, { value: 'pagat', label: 'Pagat' }, { value: 'incobrable', label: 'Incobrable' }] },
        { key: 'notice1_at', label: 'Data 1r avís', type: 'date' },
        { key: 'notice2_at', label: 'Data 2n avís', type: 'date' },
        { key: 'paid_at', label: 'Data cobrament', type: 'date' },
        { key: 'notes', label: 'Observacions', type: 'textarea' },
      ]}
      columns={[
        { label: 'Registre', render: (r) => fmtDate(r.registered_at) },
        { label: 'Alumne', render: (r) => <><strong>{r.student_name}</strong><div className="muted">{r.phone}</div></> },
        { label: 'Escola / activitat', render: (r) => <>{r.schools?.name}<div className="muted">{r.activities?.name}</div></> },
        { label: 'Període', render: (r) => r.period },
        { label: 'Pendent', className: 'num', render: (r) => <strong>{eur(pending(r))}</strong> },
        { label: 'Avisos', render: (r) => [r.notice1_at, r.notice2_at].filter(Boolean).map((d) => fmtDate(d!)).join(' · ') },
        { label: 'Estat', render: (r) => <span className={'tag ' + (r.status === 'pagat' ? 'ok' : r.status === 'incobrable' ? 'bad' : 'warn')}>{r.status}</span> },
      ]}
    />
  )
}

// ── Despeses de material ─────────────────────────────────────
interface Material {
  id: string; date: string; activity_id: string | null; school_id: string | null; supplier: string | null; description: string
  amount: number; vat_rate: number; invoice_ref: string | null; notes: string | null
  activities?: { name: string; schools: { name: string } } | null; schools?: { name: string } | null
}
export function MaterialPage() {
  const schools = useSchools()
  const acts = useActivityOptions()
  const [tab, setTab] = useState<'llista' | 'resum'>('llista')
  const [rows, setRows] = useState<Material[]>([])
  const [key, setKey] = useState(0)
  useEffect(() => {
    supabase.from('material_expenses').select('*, activities(name, schools(name)), schools(name)').then(({ data }) => setRows((data ?? []) as unknown as Material[]))
  }, [key, tab])
  const summary = useMemo(() => {
    const g = new Map<string, number>()
    for (const r of rows) {
      const k = r.activities ? `${r.activities.schools?.name} · ${r.activities.name}` : r.schools?.name ? `${r.schools.name} (general)` : 'Sense assignar'
      g.set(k, (g.get(k) ?? 0) + Number(r.amount))
    }
    return [...g.entries()].sort((a, b) => b[1] - a[1])
  }, [rows])

  return (
    <div>
      <div className="tabs" style={{ marginBottom: '.8rem' }}>
        <button className={tab === 'llista' ? 'on' : ''} onClick={() => setTab('llista')}>Despeses</button>
        <button className={tab === 'resum' ? 'on' : ''} onClick={() => setTab('resum')}>Cost per activitat</button>
      </div>
      {tab === 'llista' ? (
        <CrudPage<Material>
          title="Despeses de material" table="material_expenses" module="tresoreria" orderBy="date" ascending={false} reloadKey={key}
          select="*, activities(name, schools(name)), schools(name)"
          defaults={{ date: new Date().toISOString().slice(0, 10), vat_rate: 21 }}
          search={(r) => `${r.description} ${r.supplier} ${r.activities?.name} ${r.schools?.name} ${r.invoice_ref}`}
          fields={[
            { key: 'date', label: 'Data', type: 'date', required: true },
            { key: 'description', label: 'Descripció', required: true },
            { key: 'activity_id', label: 'Activitat', type: 'select', options: acts.map((a) => ({ value: a.id, label: a.label })) },
            { key: 'school_id', label: 'Escola (si és general)', type: 'select', options: schools.map((s) => ({ value: s.id, label: s.name })) },
            { key: 'supplier', label: 'Proveïdor' },
            { key: 'invoice_ref', label: 'Núm. factura' },
            { key: 'amount', label: 'Import total (€)', type: 'number', required: true },
            { key: 'vat_rate', label: '% IVA', type: 'number' },
            { key: 'notes', label: 'Notes', type: 'textarea' },
          ]}
          columns={[
            { label: 'Data', render: (r) => fmtDate(r.date) },
            { label: 'Descripció', render: (r) => <><strong>{r.description}</strong><div className="muted">{r.supplier}{r.invoice_ref ? ` · ${r.invoice_ref}` : ''}</div></> },
            { label: 'Activitat', render: (r) => r.activities ? `${r.activities.schools?.name} · ${r.activities.name}` : r.schools?.name },
            { label: 'Import', className: 'num', render: (r) => eur(r.amount) },
          ]}
        />
      ) : (
        <div>
          <div className="page-head"><h1>Cost de material per activitat</h1>
            <button onClick={() => { downloadCSV('material_per_activitat.csv', [['Activitat', 'Import'], ...summary]); setKey(key + 1) }}>Exportar CSV</button></div>
          {summary.length === 0 ? <Empty>Encara no hi ha despeses.</Empty> : (
            <div className="table-wrap"><table>
              <thead><tr><th>Activitat</th><th className="num">Total</th></tr></thead>
              <tbody>{summary.map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{eur(v)}</td></tr>)}</tbody>
              <tfoot><tr><th>Total</th><th className="num">{eur(summary.reduce((n, [, v]) => n + v, 0))}</th></tr></tfoot>
            </table></div>
          )}
        </div>
      )}
    </div>
  )
}
