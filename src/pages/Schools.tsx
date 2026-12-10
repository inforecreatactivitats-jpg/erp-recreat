import CrudPage from '../components/CrudPage'
import type { School } from '../lib/types'

export default function Schools() {
  return (
    <CrudPage<School>
      title="Escoles" table="schools" module="escoles" orderBy="name" defaults={{ active: true }}
      fields={[
        { key: 'name', label: 'Nom', required: true },
        { key: 'town', label: 'Població' },
        { key: 'zone', label: 'Zona', help: 'Ex.: Girona, Garrotxa i altres' },
        { key: 'contact_name', label: 'Persona de contacte' },
        { key: 'contact_email', label: 'Correu de contacte', type: 'email' },
        { key: 'contact_phone', label: 'Telèfon de contacte', type: 'tel' },
        { key: 'billing_type', label: 'Tipus de cobrament', type: 'select', options: [
          { value: 'gir_families', label: 'Gir a famílies' }, { value: 'factura', label: 'Factura a escola/AFA/Ajuntament' }, { value: 'altres', label: 'Altres' }] },
        { key: 'vat_rate', label: '% IVA', type: 'number', help: '0 si està exempt' },
        { key: 'notes', label: 'Notes', type: 'textarea' },
        { key: 'active', label: 'Activa', type: 'checkbox' },
      ]}
      columns={[
        { label: 'Nom', render: (r) => <strong>{r.name}</strong> },
        { label: 'Població', render: (r) => r.town },
        { label: 'Zona', render: (r) => r.zone },
        { label: 'Contacte', render: (r) => [r.contact_name, r.contact_phone].filter(Boolean).join(' · ') },
        { label: 'Estat', render: (r) => (r.active ? <span className="tag ok">Activa</span> : <span className="tag">Inactiva</span>) },
      ]}
    />
  )
}
