import { useEffect, useMemo, useState } from 'react'
import readXlsxFile from 'read-excel-file/browser'
import { supabase } from '../lib/supabase'
import { guessActivity, norm, parseWorkbook, type ParsedFile } from '../lib/importLlistes'
import { fmtDate } from '../lib/constants'
import { Empty, ErrorMsg, weekdaysText } from '../components/ui'

interface Opt { id: string; label: string; school_id: string; weekdays: number[] }
interface Item { file: ParsedFile; activityId: string; status: 'pendent' | 'important' | 'fet' | 'error'; result?: string }

const chunk = <T,>(a: T[], n = 500) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))

export default function Import() {
  const [opts, setOpts] = useState<Opt[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [error, setError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [open, setOpen] = useState<number | null>(null)

  useEffect(() => {
    supabase.from('activities').select('id,name,school_id,weekdays,schools(name)').eq('active', true).then(({ data }) => {
      const o = ((data ?? []) as unknown as { id: string; name: string; school_id: string; weekdays: number[]; schools: { name: string } }[])
        .map((a) => ({ id: a.id, school_id: a.school_id, weekdays: a.weekdays, label: `${a.schools?.name} · ${a.name}` }))
        .sort((a, b) => a.label.localeCompare(b.label))
      setOpts(o)
    })
  }, [])

  const onFiles = async (files: FileList | null) => {
    if (!files) return
    setReading(true); setError(null)
    const out: Item[] = []
    for (const f of Array.from(files)) {
      if (!/\.xlsx$/i.test(f.name)) { setError(`${f.name}: només s'admeten fitxers .xlsx (Drive › Baixa › Microsoft Excel).`); continue }
      try {
        const sheets = await readXlsxFile(f)
        const parsed = parseWorkbook(f.name, sheets)
        out.push({ file: parsed, activityId: guessActivity(`${f.name} ${parsed.title}`, opts), status: 'pendent' })
      } catch (e) {
        setError(`${f.name}: ${(e as Error).message}`)
      }
    }
    setItems((x) => [...x, ...out])
    setReading(false)
  }

  const setItem = (i: number, patch: Partial<Item>) => setItems((xs) => xs.map((x, k) => (k === i ? { ...x, ...patch } : x)))

  const importOne = async (i: number) => {
    const it = items[i]
    const act = opts.find((o) => o.id === it.activityId)
    if (!act) return
    setItem(i, { status: 'important', result: undefined })
    try {
      const f = it.file
      // 1. Alumnes: reaprofita els que ja existeixen a l'escola (mateix nom i cognoms)
      const { data: existing, error: e1 } = await supabase.from('students').select('id,first_name,last_name').eq('school_id', act.school_id)
      if (e1) throw e1
      const byKey = new Map((existing ?? []).map((s) => [`${norm(s.last_name)}|${norm(s.first_name)}`, s.id as string]))
      const toInsert = f.students.filter((s) => !byKey.has(s.key))
      for (const part of chunk(toInsert)) {
        const { data, error } = await supabase.from('students').insert(part.map((s) => ({
          school_id: act.school_id, first_name: s.first_name || '(sense nom)', last_name: s.last_name || null, grade: s.grade,
          phones: s.phones, afa_member: s.afa_member, leaves_alone: s.leaves_alone,
        }))).select('id,first_name,last_name')
        if (error) throw error
        for (const s of data ?? []) byKey.set(`${norm(s.last_name)}|${norm(s.first_name)}`, s.id)
      }
      // 2. Inscripcions
      const { data: enr, error: e2 } = await supabase.from('enrollments').select('id,student_id').eq('activity_id', act.id)
      if (e2) throw e2
      const enrolled = new Map((enr ?? []).map((e) => [e.student_id as string, e.id as string]))
      const sameDays = (w: number[]) => !w.length || (w.length === act.weekdays.length && w.every((d) => act.weekdays.includes(d)))
      const newEnr = f.students.filter((s) => !enrolled.has(byKey.get(s.key)!)).map((s) => ({
        activity_id: act.id, student_id: byKey.get(s.key)!, start_date: s.start || '2026-10-01',
        end_date: s.end, weekdays: sameDays(s.weekdays) ? null : s.weekdays, notes: 'Importat del Drive',
      }))
      for (const part of chunk(newEnr)) { const { error } = await supabase.from('enrollments').insert(part); if (error) throw error }
      for (const s of f.students.filter((s) => s.end && enrolled.has(byKey.get(s.key)!))) {
        await supabase.from('enrollments').update({ end_date: s.end }).eq('id', enrolled.get(byKey.get(s.key)!)!)
      }
      // 3. Sessions
      if (f.dates.length) {
        const { error: e3 } = await supabase.from('sessions').upsert(f.dates.map((d) => ({ activity_id: act.id, date: d, notes: 'Importat del Drive' })),
          { onConflict: 'activity_id,date', ignoreDuplicates: true })
        if (e3) throw e3
      }
      const { data: ses, error: e4 } = await supabase.from('sessions').select('id,date').eq('activity_id', act.id).in('date', f.dates.length ? f.dates : ['1900-01-01'])
      if (e4) throw e4
      const sesByDate = new Map((ses ?? []).map((s) => [s.date as string, s.id as string]))
      // 4. Assistència
      const att = f.students.flatMap((s) => Object.entries(s.marks).filter(([d, m]) => m && sesByDate.has(d))
        .map(([d, m]) => ({ session_id: sesByDate.get(d)!, student_id: byKey.get(s.key)!, status: m })))
      for (const part of chunk(att)) {
        const { error } = await supabase.from('attendance').upsert(part, { onConflict: 'session_id,student_id' })
        if (error) throw error
      }
      setItem(i, { status: 'fet', result: `${toInsert.length} alumnes nous, ${newEnr.length} inscripcions, ${f.dates.length} sessions, ${att.length} marques` })
    } catch (e) {
      setItem(i, { status: 'error', result: (e as Error).message })
    }
  }

  const importAll = async () => {
    for (let i = 0; i < items.length; i++) if (items[i].status === 'pendent' && items[i].activityId) await importOne(i)
  }
  const ready = useMemo(() => items.filter((x) => x.status === 'pendent' && x.activityId).length, [items])

  return (
    <div>
      <div className="page-head">
        <h1>Importar llistes del Drive</h1>
        {ready > 0 && <button className="primary" onClick={importAll}>Importar {ready} fitxers</button>}
      </div>
      <div className="info">
        <p><strong>Com fer-ho:</strong> al Drive, obre la carpeta <em>Llistes assistència 26-27</em>, selecciona tots els fulls i fes clic dret › <em>Baixa</em>. Google els convertirà a Excel (.xlsx) dins un .zip: descomprimeix-lo i arrossega aquí els fitxers.</p>
        <p className="muted">Els fitxers es llegeixen dins el navegador. Només s'envien a la base de dades els alumnes, inscripcions i marques d'assistència del fitxer que importis. Si tornes a importar un fitxer, s'actualitzen les marques sense duplicar alumnes.</p>
      </div>
      <label className="dropzone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFiles(e.dataTransfer.files) }}>
        <input type="file" accept=".xlsx" multiple onChange={(e) => onFiles(e.target.files)} hidden />
        {reading ? 'Llegint…' : 'Arrossega aquí els fitxers .xlsx o fes clic per triar-los'}
      </label>
      <ErrorMsg error={error} />
      {items.length === 0 ? <Empty>Encara no has afegit cap fitxer.</Empty> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Fitxer</th><th>Detectat</th><th>Activitat de l'ERP</th><th>Estat</th><th /></tr></thead>
            <tbody>
              {items.map((it, i) => {
                const f = it.file
                const marks = f.students.reduce((n, s) => n + Object.values(s.marks).filter(Boolean).length, 0)
                return (
                  <tr key={i}>
                    <td><strong>{f.fileName}</strong><div className="muted">{f.title}</div>
                      {f.warnings.map((w) => <div key={w} className="tag warn">{w}</div>)}</td>
                    <td className="small-text">
                      {f.students.length} alumnes · {f.dates.length} sessions · {marks} marques<br />
                      <span className="muted">Pestanyes: {f.sheets.join(', ') || '—'} · Dies: {weekdaysText(f.weekdays)}{!f.usesF && f.dates.length > 0 && ' · buit = falta'}</span><br />
                      <button className="link" onClick={() => setOpen(open === i ? null : i)}>{open === i ? 'Amagar' : 'Veure alumnes'}</button>
                    </td>
                    <td>
                      <select value={it.activityId} onChange={(e) => setItem(i, { activityId: e.target.value })} disabled={it.status === 'fet' || it.status === 'important'}>
                        <option value="">— Tria l'activitat —</option>
                        {opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                      </select>
                    </td>
                    <td>
                      {it.status === 'fet' ? <span className="tag ok">Importat</span> : it.status === 'error' ? <span className="tag bad">Error</span> : it.status === 'important' ? 'Important…' : <span className="tag">Pendent</span>}
                      {it.result && <div className="muted">{it.result}</div>}
                    </td>
                    <td className="actions">
                      {it.status !== 'fet' && <button className="small primary" disabled={!it.activityId || it.status === 'important'} onClick={() => importOne(i)}>Importar</button>}
                      <button className="small" onClick={() => setItems((xs) => xs.filter((_, k) => k !== i))}>Treure</button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {open !== null && items[open] && (
        <div className="card" style={{ marginTop: '1rem' }}>
          <h3>{items[open].file.fileName}</h3>
          <div className="table-wrap"><table>
            <thead><tr><th>Alumne</th><th>Curs</th><th>Dies</th><th>Alta</th><th>Baixa</th><th>P</th><th>F</th><th>J</th></tr></thead>
            <tbody>{items[open].file.students.map((s) => {
              const v = Object.values(s.marks)
              return <tr key={s.key}><td>{s.last_name}, {s.first_name}</td><td>{s.grade}</td><td>{weekdaysText(s.weekdays)}</td>
                <td>{s.start && fmtDate(s.start)}</td><td>{s.end && fmtDate(s.end)}</td>
                <td>{v.filter((m) => m === 'P').length}</td><td>{v.filter((m) => m === 'F').length}</td><td>{v.filter((m) => m === 'J').length}</td></tr>
            })}</tbody>
          </table></div>
        </div>
      )}
    </div>
  )
}
