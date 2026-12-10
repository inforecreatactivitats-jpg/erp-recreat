import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { fmtDate } from '../lib/constants'
import { currentMonth, downloadCSV, eur, monthLabel, useActivityOptions, useMonitors } from '../lib/hooks'
import CrudPage from '../components/CrudPage'
import { Empty, ErrorMsg } from '../components/ui'

interface PayRow {
  monitor_id: string; monitor_name: string; pay_mode: string | null; regular_hours: number; regular_amount: number
  subst_hours: number; subst_amount: number; expenses: number; total: number
  detail: { activitat: string; escola: string; dies: number; hores: number; preu: number; import: number }[]
}

export function Payroll() {
  const [month, setMonth] = useState(currentMonth())
  const [rows, setRows] = useState<PayRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    supabase.rpc('payroll', { p_month: month }).then(({ data, error }) => {
      setError(error?.message ?? null); setRows((data ?? []) as PayRow[]); setLoading(false)
    })
  }, [month])

  const sum = (k: keyof PayRow) => rows.reduce((n, r) => n + Number(r[k] ?? 0), 0)
  const noRate = rows.filter((r) => r.detail.some((d) => !d.preu))

  return (
    <div>
      <div className="page-head"><h1>Nòmines · {monthLabel(month)}</h1>
        {rows.length > 0 && <button onClick={() => downloadCSV(`nomines_${month.slice(0, 7)}.csv`, [
          ['Monitor', 'Tipus', 'Escola', 'Activitat', 'Dies', 'Hores', 'Preu/hora', 'Import'],
          ...rows.flatMap((r) => [
            ...r.detail.map((d) => [r.monitor_name, r.pay_mode, d.escola, d.activitat, d.dies, d.hores, d.preu, d.import]),
            ...(r.subst_hours ? [[r.monitor_name, r.pay_mode, '', 'Substitucions', '', r.subst_hours, '', r.subst_amount]] : []),
            ...(r.expenses ? [[r.monitor_name, r.pay_mode, '', 'Tiquets / km / altres', '', '', '', r.expenses]] : []),
            [r.monitor_name, r.pay_mode, '', 'TOTAL', '', Number(r.regular_hours) + Number(r.subst_hours), '', r.total],
          ])])}>Exportar CSV</button>}
      </div>
      <div className="toolbar">
        <input type="month" value={month.slice(0, 7)} onChange={(e) => setMonth(`${e.target.value}-01`)} style={{ width: 'auto' }} />
        <span className="muted">{rows.length} monitors · {(sum('regular_hours') + sum('subst_hours')).toFixed(1)} h · <strong>{eur(sum('total'))}</strong></span>
      </div>
      <ErrorMsg error={error} />
      {noRate.length > 0 && <div className="tag warn">{noRate.length} monitors tenen activitats sense preu/hora. Posa'l a la fitxa del monitor (preu per defecte) o a cada activitat.</div>}
      {loading ? <Empty>Calculant…</Empty> : rows.length === 0 ? <Empty>No hi ha dades aquest mes.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Monitor</th><th className="num">Hores</th><th className="num">Activitats</th><th className="num">Substitucions</th><th className="num">Tiquets/km</th><th className="num">Total</th></tr></thead>
          <tbody>{rows.flatMap((r) => [
            <tr key={r.monitor_id} className="clickable" onClick={() => setOpen(open === r.monitor_id ? null : r.monitor_id)}>
              <td><strong>{r.monitor_name}</strong> <span className="muted">{r.pay_mode}</span></td>
              <td className="num">{(Number(r.regular_hours) + Number(r.subst_hours)).toFixed(2)}</td>
              <td className="num">{eur(r.regular_amount)}</td>
              <td className="num">{Number(r.subst_amount) ? eur(r.subst_amount) : ''}</td>
              <td className="num">{Number(r.expenses) ? eur(r.expenses) : ''}</td>
              <td className="num"><strong>{eur(r.total)}</strong></td>
            </tr>,
            open === r.monitor_id && (
              <tr key={r.monitor_id + 'd'} className="detail-row"><td colSpan={6}>
                <table className="inner"><tbody>{r.detail.map((d, i) => (
                  <tr key={i}><td>{d.escola} · {d.activitat}</td><td className="num">{d.dies} dies</td><td className="num">{d.hores} h</td>
                    <td className="num">{d.preu ? `${eur(d.preu)}/h` : <span className="tag warn">sense preu</span>}</td><td className="num">{eur(d.import)}</td></tr>
                ))}</tbody></table>
                <Link to={`/monitors/${r.monitor_id}`}>Fitxa del monitor</Link>
              </td></tr>
            ),
          ])}</tbody>
        </table></div>
      )}
      <p className="muted">Càlcul: dies programats de cada activitat del mes (sense festius ni sessions anul·lades, i sense els dies en què l'han substituït) × durada × preu/hora. S'hi sumen les substitucions fetes i els tiquets/km. És una estimació per preparar la nòmina; revisa-la abans de passar-la a la gestoria.</p>
    </div>
  )
}

interface Subst {
  id: string; activity_id: string; date: string; absent_monitor_id: string | null; substitute_monitor_id: string
  hours: number | null; hourly_rate: number | null; reason: string | null; notes: string | null
  activities?: { name: string; schools: { name: string } }; absent?: { full_name: string } | null; substitute?: { full_name: string }
}
export function Substitutions() {
  const monitors = useMonitors()
  const acts = useActivityOptions()
  const mOpts = monitors.filter((m) => m.status !== 'baixa').map((m) => ({ value: m.id, label: m.full_name }))
  return (
    <CrudPage<Subst>
      title="Substitucions" table="substitutions" module="nomines" orderBy="date" ascending={false} newLabel="+ Nova substitució"
      select="*, activities(name, schools(name)), absent:monitors!substitutions_absent_monitor_id_fkey(full_name), substitute:monitors!substitutions_substitute_monitor_id_fkey(full_name)"
      defaults={{ date: new Date().toISOString().slice(0, 10) }}
      search={(r) => `${r.activities?.schools?.name} ${r.activities?.name} ${r.absent?.full_name} ${r.substitute?.full_name} ${r.reason}`}
      fields={[
        { key: 'date', label: 'Data', type: 'date', required: true },
        { key: 'activity_id', label: 'Activitat', type: 'select', required: true, options: acts.map((a) => ({ value: a.id, label: a.label })) },
        { key: 'absent_monitor_id', label: 'Monitor absent', type: 'select', options: mOpts },
        { key: 'substitute_monitor_id', label: 'Substitut', type: 'select', required: true, options: mOpts },
        { key: 'hours', label: 'Hores', type: 'number', help: "Buit = durada de l'activitat" },
        { key: 'hourly_rate', label: 'Preu/hora (€)', type: 'number', help: 'Buit = preu del substitut' },
        { key: 'reason', label: 'Motiu' },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ]}
      columns={[
        { label: 'Data', render: (r) => fmtDate(r.date) },
        { label: 'Activitat', render: (r) => <>{r.activities?.schools?.name}<div className="muted">{r.activities?.name}</div></> },
        { label: 'Absent', render: (r) => r.absent?.full_name },
        { label: 'Substitut', render: (r) => <strong>{r.substitute?.full_name}</strong> },
        { label: 'Hores', className: 'num', render: (r) => r.hours ?? '—' },
        { label: 'Motiu', render: (r) => r.reason },
      ]}
    />
  )
}

interface Expense { id: string; monitor_id: string; date: string; kind: string; km: number | null; amount: number; description: string | null; monitors?: { full_name: string } }
const EXP: Record<string, string> = { tiquet: 'Tiquet', km: 'Quilòmetres', hores_extra: 'Hores extra', altres: 'Altres' }
export function MonitorExpenses() {
  const monitors = useMonitors()
  return (
    <CrudPage<Expense>
      title="Tiquets, km i extres" table="monitor_expenses" module="nomines" orderBy="date" ascending={false} select="*, monitors(full_name)"
      defaults={{ date: new Date().toISOString().slice(0, 10), kind: 'tiquet' }}
      search={(r) => `${r.monitors?.full_name} ${r.description}`}
      fields={[
        { key: 'monitor_id', label: 'Monitor', type: 'select', required: true, options: monitors.map((m) => ({ value: m.id, label: m.full_name })) },
        { key: 'date', label: 'Data', type: 'date', required: true },
        { key: 'kind', label: 'Tipus', type: 'select', options: Object.entries(EXP).map(([value, label]) => ({ value, label })) },
        { key: 'km', label: 'Km', type: 'number' },
        { key: 'amount', label: 'Import a pagar (€)', type: 'number', required: true },
        { key: 'description', label: 'Descripció', full: true },
      ]}
      columns={[
        { label: 'Data', render: (r) => fmtDate(r.date) },
        { label: 'Monitor', render: (r) => <strong>{r.monitors?.full_name}</strong> },
        { label: 'Tipus', render: (r) => EXP[r.kind] ?? r.kind },
        { label: 'Descripció', render: (r) => [r.description, r.km ? `${r.km} km` : ''].filter(Boolean).join(' · ') },
        { label: 'Import', className: 'num', render: (r) => eur(r.amount) },
      ]}
    />
  )
}
