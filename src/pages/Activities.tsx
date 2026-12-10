import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import CrudPage from '../components/CrudPage'
import { weekdaysText } from '../components/ui'
import { KINDS, hhmm } from '../lib/constants'
import { useSchools } from '../lib/hooks'
import type { Activity } from '../lib/types'

export default function Activities() {
  const schools = useSchools()
  const nav = useNavigate()
  const [school, setSchool] = useState('')
  const [kind, setKind] = useState('')
  return (
    <CrudPage<Activity>
      title="Activitats" table="activities" module="activitats"
      select="*, schools(name), activity_monitors(role, monitors(id, full_name))" orderBy="name"
      defaults={{ active: true, kind: 'extraescolar', course: '2026-27', weekdays: [], start_date: '2026-10-01', end_date: '2027-05-31', school_id: school || undefined }}
      search={(r) => `${r.name} ${r.schools?.name} ${r.activity_monitors?.map((m) => m.monitors.full_name).join(' ')}`}
      onRowClick={(r) => nav(`/activitats/${r.id}`)}
      filters={<>
        <select value={school} onChange={(e) => setSchool(e.target.value)}>
          <option value="">Totes les escoles</option>
          {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Tots els tipus</option>
          {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </>}
      applyFilters={(r) => (!school || r.school_id === school) && (!kind || r.kind === kind)}
      fields={[
        { key: 'name', label: 'Nom de l\'activitat', required: true },
        { key: 'school_id', label: 'Escola', type: 'select', required: true, options: schools.map((s) => ({ value: s.id, label: s.name })) },
        { key: 'kind', label: 'Tipus', type: 'select', options: Object.entries(KINDS).map(([value, label]) => ({ value, label })) },
        { key: 'course', label: 'Curs escolar' },
        { key: 'weekdays', label: 'Dies', type: 'weekdays', full: true },
        { key: 'start_time', label: 'Hora d\'inici', type: 'time' },
        { key: 'end_time', label: 'Hora de final', type: 'time' },
        { key: 'start_date', label: 'Data d\'inici', type: 'date' },
        { key: 'end_date', label: 'Data de final', type: 'date' },
        { key: 'groups', label: 'Grups / cursos', help: 'Ex.: 3r a 6è' },
        { key: 'price_month', label: 'Preu mensual (€)', type: 'number' },
        { key: 'price_day', label: 'Preu per dia esporàdic (€)', type: 'number', help: 'Acollides: preu per als que venen dies solts' },
        { key: 'schedule_text', label: 'Horari (text lliure)', full: true },
        { key: 'notes', label: 'Notes', type: 'textarea' },
        { key: 'active', label: 'Activa', type: 'checkbox' },
      ]}
      columns={[
        { label: 'Activitat', render: (r) => <strong>{r.name}</strong> },
        { label: 'Escola', render: (r) => r.schools?.name },
        { label: 'Tipus', render: (r) => <span className={'tag k-' + r.kind}>{KINDS[r.kind]}</span> },
        { label: 'Dies', render: (r) => weekdaysText(r.weekdays) },
        { label: 'Horari', render: (r) => (r.start_time ? `${hhmm(r.start_time)}–${hhmm(r.end_time)}` : r.schedule_text) },
        { label: 'Monitors', render: (r) => r.activity_monitors?.map((m) => m.monitors.full_name).join(', ') },
      ]}
    />
  )
}
