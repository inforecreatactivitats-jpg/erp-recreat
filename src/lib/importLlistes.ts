// Lector de les llistes d'assistència del Drive (Excel descarregat de Google Sheets).
// Format esperat (flexible): una pestanya per mes; dins, una o més seccions amb una
// fila de capçalera que conté "Cognoms" i "Nom"; columnes opcionals Curs, Telèfon(s),
// Dies / Dies/setm., Sortir sols, Soci AFA, columnes per dia de la setmana (Dilluns…)
// i columnes de data dd/mm. Marques: X = present, F = falta, J = justificada, BAIXA.
import type { Row, Sheet } from 'read-excel-file/browser'

export const norm = (s: unknown) =>
  String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

const DAY_WORDS: Record<string, number> = {
  dilluns: 1, dimarts: 2, dimecres: 3, dijous: 4, divendres: 5, dissabte: 6, diumenge: 7,
  dl: 1, dt: 2, dc: 3, dj: 4, dv: 5,
}
const MONTHS: Record<string, number> = {
  gener: 1, febrer: 2, marc: 3, abril: 4, maig: 5, juny: 6, juliol: 7, agost: 8, setembre: 9, octubre: 10, novembre: 11, desembre: 12,
}

export function parseDays(text: unknown): number[] {
  const out = new Set<number>()
  for (const tok of norm(text).split(/[^a-z]+/)) if (DAY_WORDS[tok]) out.add(DAY_WORDS[tok])
  return [...out].sort()
}

export type Mark = 'P' | 'F' | 'J'
export interface ParsedStudent {
  key: string
  first_name: string
  last_name: string
  grade: string | null
  phones: string | null
  afa_member: boolean | null
  leaves_alone: boolean | null
  weekdays: number[]
  start: string
  end: string | null // data de baixa
  marks: Record<string, Mark | null>
}
export interface ParsedFile {
  fileName: string
  title: string
  sheets: string[]
  students: ParsedStudent[]
  dates: string[] // dies amb alguna marca (sessions fetes)
  weekdays: number[]
  usesF: boolean
  warnings: string[]
}

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
const dow = (isoDate: string) => {
  const [y, m, d] = isoDate.split('-').map(Number)
  return ((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7) + 1
}
const yesNo = (v: unknown): boolean | null => {
  const n = norm(v)
  if (!n) return null
  if (['x', 'si', 's', 'yes', '1', 'true'].includes(n)) return true
  if (['no', 'n', '0', 'false', '-'].includes(n)) return false
  return null
}
const cellText = (v: unknown) => (v instanceof Date ? '' : String(v ?? '').trim())

function sheetYearMonth(sheet: Sheet, courseStart: number) {
  let month = 0
  for (const [k, v] of Object.entries(MONTHS)) if (norm(sheet.sheet).includes(k)) month = v
  let year = 0
  for (const row of sheet.data.slice(0, 4)) for (const c of row) {
    const t = norm(c)
    for (const [k, v] of Object.entries(MONTHS)) if (!month && t.includes(k)) month = v
    const y = t.match(/\b(20\d\d)\b/)
    if (y && !year) year = Number(y[1])
  }
  if (!year && month) year = month >= 8 ? courseStart : courseStart + 1
  return { year, month }
}

function dateFromHeader(h: unknown, year: number, month: number): string | null {
  if (h instanceof Date) return iso(h.getUTCFullYear(), h.getUTCMonth() + 1, h.getUTCDate())
  const m = String(h ?? '').trim().match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/)
  if (!m) return null
  const d = Number(m[1]), mo = Number(m[2])
  let y = m[3] ? Number(m[3]) : 0
  if (y && y < 100) y += 2000
  if (!y) y = year && month ? (mo < month - 6 ? year + 1 : year) : (mo >= 8 ? 2026 : 2027)
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null
  return iso(y, mo, d)
}

export function parseWorkbook(fileName: string, sheets: Sheet[], courseStart = 2026): ParsedFile {
  const students = new Map<string, ParsedStudent>()
  const dates = new Set<string>()
  const allDays = new Set<number>()
  const warnings: string[] = []
  const used: string[] = []
  let usesF = false
  let title = ''

  for (const sheet of sheets) {
    const { year, month } = sheetYearMonth(sheet, courseStart)
    const rows = sheet.data
    let found = false
    if (!title) {
      const t = rows.slice(0, 3).map((r) => r.filter((c) => c != null && !(c instanceof Date)).join(' ')).filter(Boolean)
      title = t.join(' · ')
    }
    for (let i = 0; i < rows.length; i++) {
      const head = rows[i].map(norm)
      const iCog = head.findIndex((h) => h === 'cognoms' || h === 'cognom')
      const iNom = head.findIndex((h) => h === 'nom')
      if (iCog < 0 && iNom < 0) continue
      if (iNom < 0) continue
      found = true
      // Etiqueta de secció: primera fila no buida per sobre de la capçalera
      let sectionDays: number[] = []
      for (let k = i - 1; k >= 0 && k >= i - 3; k--) {
        const txt = rows[k].map(cellText).join(' ')
        const d = parseDays(txt)
        if (d.length) { sectionDays = d; break }
      }
      const col = (pred: (h: string) => boolean) => head.findIndex(pred)
      const iCurs = col((h) => h === 'curs' || h === 'grup' || h === 'curs/grup')
      const iTel = col((h) => h.startsWith('telefon'))
      const iDies = col((h) => h.startsWith('dies'))
      const iSortir = col((h) => h.includes('sortir'))
      const iAfa = col((h) => h.includes('afa') || h.includes('soci'))
      const dayCols: { idx: number; day: number }[] = []
      const dateCols: { idx: number; date: string }[] = []
      rows[i].forEach((h, idx) => {
        const n = norm(h)
        if (DAY_WORDS[n] && n.length > 2) dayCols.push({ idx, day: DAY_WORDS[n] })
        const d = dateFromHeader(h, year, month)
        if (d) dateCols.push({ idx, date: d })
      })
      if (!dateCols.length) warnings.push(`${sheet.sheet}: no s'han trobat columnes de data a la fila ${i + 1}`)
      const sheetStart = dateCols.length ? dateCols.map((d) => d.date).sort()[0] : (year && month ? iso(year, month, 1) : '')

      for (let j = i + 1; j < rows.length; j++) {
        const r = rows[j]
        const rn = r.map(norm)
        if (rn.includes('nom') && (rn.includes('cognoms') || rn.includes('cognom'))) break
        const first = cellText(r[iNom])
        const last = iCog >= 0 ? cellText(r[iCog]) : ''
        if (!first && !last) {
          // fila buida o d'etiqueta: si porta dies de la setmana, comença secció nova sense capçalera
          continue
        }
        if (/^(total|totals|suma)/i.test(first) || /^(total|totals|suma)/i.test(last)) continue
        const key = `${norm(last)}|${norm(first)}`
        let s = students.get(key)
        if (!s) {
          s = { key, first_name: first, last_name: last, grade: null, phones: null, afa_member: null, leaves_alone: null, weekdays: [], start: sheetStart, end: null, marks: {} }
          students.set(key, s)
        }
        if (sheetStart && (!s.start || sheetStart < s.start)) s.start = sheetStart
        if (iCurs >= 0 && cellText(r[iCurs])) s.grade = cellText(r[iCurs])
        if (iTel >= 0 && cellText(r[iTel])) s.phones = cellText(r[iTel])
        if (iAfa >= 0 && yesNo(r[iAfa]) !== null) s.afa_member = yesNo(r[iAfa])
        if (iSortir >= 0 && yesNo(r[iSortir]) !== null) s.leaves_alone = yesNo(r[iSortir])

        let days: number[] = dayCols.filter((c) => norm(r[c.idx])).map((c) => c.day)
        const diesTxt = iDies >= 0 ? norm(r[iDies]) : ''
        const baixaDies = diesTxt.includes('baixa')
        if (!days.length && diesTxt) days = parseDays(diesTxt)
        if (!days.length) days = sectionDays
        for (const d of days) if (!s.weekdays.includes(d)) s.weekdays = [...s.weekdays, d].sort()
        days.forEach((d) => allDays.add(d))

        for (const c of dateCols) {
          const v = norm(r[c.idx])
          if (!v) { if (!(c.date in s.marks)) s.marks[c.date] = null; continue }
          if (v.includes('baixa')) { if (!s.end || c.date < s.end) s.end = c.date; continue }
          const m: Mark | null = v === 'x' || v === 'p' || v === '1' || v === 'si' ? 'P' : v === 'f' || v === '0' ? 'F' : v === 'j' ? 'J' : null
          if (m === 'F') usesF = true
          if (m) { s.marks[c.date] = m; dates.add(c.date) }
        }
        if (baixaDies && !s.end) {
          // "BAIXA" a la columna Dies: plega després de l'últim dia marcat d'aquest full
          const marked = dateCols.filter((c) => norm(r[c.idx])).map((c) => c.date).sort()
          const last = marked.length ? marked[marked.length - 1] : sheetStart
          const nd = new Date(last + 'T00:00:00Z'); nd.setUTCDate(nd.getUTCDate() + 1)
          s.end = nd.toISOString().slice(0, 10)
        }
      }
    }
    if (found) used.push(sheet.sheet)
  }

  // Si el full no fa servir mai la F, una casella buida en un dia amb sessió feta
  // i que a l'alumne li tocava venir es compta com a falta.
  const list = [...students.values()]
  for (const s of list) {
    for (const [d, m] of Object.entries(s.marks)) {
      if (m !== null) continue
      if (!usesF && dates.has(d) && (!s.weekdays.length || s.weekdays.includes(dow(d))) && (!s.end || d < s.end) && d >= s.start) s.marks[d] = 'F'
      else delete s.marks[d]
    }
  }
  if (!list.length) warnings.push('No s\'ha trobat cap alumne (cal una fila de capçalera amb "Cognoms" i "Nom").')
  return {
    fileName, title, sheets: used, students: list.sort((a, b) => a.key.localeCompare(b.key)),
    dates: [...dates].sort(), weekdays: [...allDays].sort(), usesF, warnings,
  }
}

export function guessActivity<T extends { id: string; label: string }>(text: string, options: T[]): string {
  const words = new Set(norm(text).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['llista', 'llistes', 'assistencia', 'xlsx', 'escola', 'institut', 'octubre', 'novembre', 'desembre'].includes(w)))
  let best = '', bestScore = 0
  for (const o of options) {
    const ow = norm(o.label).split(/[^a-z0-9]+/).filter((w) => w.length > 2)
    const score = ow.filter((w) => words.has(w)).length / Math.max(1, Math.sqrt(ow.length))
    if (score > bestScore) { bestScore = score; best = o.id }
  }
  return bestScore >= 0.7 ? best : ''
}

export type { Row }
