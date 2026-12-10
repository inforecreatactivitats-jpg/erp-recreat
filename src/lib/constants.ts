export type Level = 'none' | 'read' | 'write'
export type Role = 'admin' | 'coordinador' | 'monitor'

// Mòduls que l'administrador pot activar per a cada coordinador.
// Els que tenen `soon: true` encara no estan construïts però ja es poden preparar.
export const MODULES: { key: string; label: string; soon?: boolean }[] = [
  { key: 'escoles', label: 'Escoles' },
  { key: 'activitats', label: 'Activitats' },
  { key: 'monitors', label: 'Monitors' },
  { key: 'alumnes', label: 'Alumnes i inscripcions' },
  { key: 'assistencia', label: 'Assistència' },
  { key: 'visites', label: 'Visites i avaluacions' },
  { key: 'tasques', label: 'Tasques de coordinació' },
  { key: 'tresoreria', label: 'Tresoreria i cobraments' },
  { key: 'nomines', label: 'Nòmines i substitucions' },
]

export const WEEKDAYS = ['', 'Dl', 'Dt', 'Dc', 'Dj', 'Dv', 'Ds', 'Dg']
export const WEEKDAYS_LONG = ['', 'Dilluns', 'Dimarts', 'Dimecres', 'Dijous', 'Divendres', 'Dissabte', 'Diumenge']
export const KINDS: Record<string, string> = {
  extraescolar: 'Extraescolar', acollida: 'Acollida', migdia: 'Migdia', casal: 'Casal', altres: 'Altres',
}
export const STATUS_LABEL: Record<string, string> = { P: 'Present', F: 'Falta', J: 'Justificada' }

export const isoDow = (d: Date) => ((d.getDay() + 6) % 7) + 1
export const toISO = (d: Date) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return z.toISOString().slice(0, 10)
}
export const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}
export const hhmm = (t?: string | null) => (t ? t.slice(0, 5) : '')

// Criteris d'avaluació de les visites (mateixos que el "Resum visites monitors")
export const CRITERIA: { key: string; label: string }[] = [
  { key: 'puntualitat', label: 'Puntualitat i preparació' },
  { key: 'iniciativa', label: 'Iniciativa i actitud activa' },
  { key: 'lideratge', label: 'Lideratge i control del grup' },
  { key: 'tracte', label: 'Tracte, empatia i motivació' },
  { key: 'programacio', label: 'Programació i gestió del temps' },
  { key: 'explicacions', label: 'Explicacions i comunicació' },
  { key: 'catala', label: 'Vocabulari i ús del català' },
  { key: 'participacio', label: 'Participació dels infants' },
  { key: 'conflictes', label: 'Gestió de conflictes' },
  { key: 'organitzacio', label: 'Organització i material' },
]
export const SCORE_MAX = 10

export const DOC_KINDS: Record<string, string> = {
  contracte: 'Contracte', normativa: 'Normativa interna', dades_personals: 'Fitxa de dades personals',
  delictes_sexuals: 'Certificat delictes sexuals', titulacio: 'Titulació', proteccio_dades: 'Protecció de dades', altres: 'Altres',
}
export const REQUIRED_DOCS = ['contracte', 'normativa', 'delictes_sexuals', 'proteccio_dades']
