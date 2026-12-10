import { useState } from 'react'
import CrudPage from '../components/CrudPage'
import { useSchools } from '../lib/hooks'
import type { Student } from '../lib/types'

export default function Students() {
  const schools = useSchools()
  const [school, setSchool] = useState('')
  return (
    <CrudPage<Student>
      title="Alumnes" table="students" module="alumnes" select="*, schools(name)" orderBy="last_name"
      defaults={{ school_id: school || undefined }}
      search={(r) => `${r.first_name} ${r.last_name} ${r.grade} ${r.guardian_name} ${r.phones}`}
      filters={
        <select value={school} onChange={(e) => setSchool(e.target.value)}>
          <option value="">Totes les escoles</option>
          {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      }
      applyFilters={(r) => !school || r.school_id === school}
      fields={[
        { key: 'first_name', label: 'Nom', required: true },
        { key: 'last_name', label: 'Cognoms' },
        { key: 'school_id', label: 'Escola', type: 'select', required: true, options: schools.map((s) => ({ value: s.id, label: s.name })) },
        { key: 'grade', label: 'Curs', help: 'Ex.: I5, 3r, 6è' },
        { key: 'guardian_name', label: 'Pare/mare/tutor' },
        { key: 'phones', label: 'Telèfons' },
        { key: 'email', label: 'Correu família', type: 'email' },
        { key: 'allergies', label: 'Al·lèrgies / salut' },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ]}
      columns={[
        { label: 'Cognoms', render: (r) => <strong>{r.last_name}</strong> },
        { label: 'Nom', render: (r) => r.first_name },
        { label: 'Curs', render: (r) => r.grade },
        { label: 'Escola', render: (r) => r.schools?.name },
        { label: 'Telèfons', render: (r) => r.phones },
        { label: 'Al·lèrgies', render: (r) => r.allergies && <span className="tag warn">{r.allergies}</span> },
      ]}
    />
  )
}
