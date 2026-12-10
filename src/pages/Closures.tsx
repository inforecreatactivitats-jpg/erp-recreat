import CrudPage from '../components/CrudPage'
import { fmtDate } from '../lib/constants'
import { useSchools } from '../lib/hooks'

interface Closure { id: string; date: string; school_id: string | null; description: string | null }

// Festius i dies sense activitat: no generen avisos de "llista sense passar"
export default function Closures() {
  const schools = useSchools()
  const name = (id: string | null) => (id ? schools.find((s) => s.id === id)?.name : 'Totes les escoles')
  return (
    <CrudPage<Closure>
      title="Festius i dies sense activitat" table="closures" module="activitats" orderBy="date"
      search={(r) => `${r.date} ${r.description} ${name(r.school_id)}`}
      fields={[
        { key: 'date', label: 'Data', type: 'date', required: true },
        { key: 'school_id', label: 'Escola', type: 'select', options: schools.map((s) => ({ value: s.id, label: s.name })), help: 'Deixa-ho buit si és festiu per a totes' },
        { key: 'description', label: 'Motiu', full: true },
      ]}
      columns={[
        { label: 'Data', render: (r) => <strong>{fmtDate(r.date)}</strong> },
        { label: 'Escola', render: (r) => name(r.school_id) },
        { label: 'Motiu', render: (r) => r.description },
      ]}
    />
  )
}
