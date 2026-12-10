import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import CrudPage from '../components/CrudPage'
import type { Monitor } from '../lib/types'

export default function Monitors() {
  const [status, setStatus] = useState('actiu')
  const nav = useNavigate()
  return (
    <CrudPage<Monitor>
      title="Monitors" table="monitors" module="monitors" orderBy="full_name" defaults={{ status: 'actiu' }}
      search={(r) => `${r.full_name} ${r.email} ${r.phone} ${r.zone}`}
      filters={
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Tots els estats</option>
          <option value="actiu">Actius</option>
          <option value="pendent">Pendents</option>
          <option value="baixa">Baixa</option>
        </select>
      }
      applyFilters={(r) => !status || r.status === status}
      onRowClick={(r) => nav(`/monitors/${r.id}`)}
      fields={[
        { key: 'full_name', label: 'Nom i cognoms', required: true },
        { key: 'email', label: 'Correu', type: 'email' },
        { key: 'phone', label: 'Telèfon', type: 'tel' },
        { key: 'dni', label: 'DNI/NIE' },
        { key: 'birth_date', label: 'Data de naixement', type: 'date' },
        { key: 'ss_number', label: 'Núm. Seguretat Social' },
        { key: 'iban', label: 'IBAN' },
        { key: 'zone', label: 'Zona' },
        { key: 'start_date', label: "Data d'alta", type: 'date' },
        { key: 'pay_mode', label: 'Tipus de pagament', type: 'select', options: [
          { value: 'nomina', label: 'Nòmina' }, { value: 'autonom', label: 'Autònom' }, { value: 'altres', label: 'Altres' }] },
        { key: 'hourly_rate', label: 'Preu/hora per defecte (€)', type: 'number', help: 'Es pot ajustar per activitat' },
        { key: 'address', label: 'Adreça', full: true },
        { key: 'status', label: 'Estat', type: 'select', options: [
          { value: 'actiu', label: 'Actiu' }, { value: 'pendent', label: 'Pendent' }, { value: 'baixa', label: 'Baixa' }] },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ]}
      columns={[
        { label: 'Nom', render: (r) => <strong>{r.full_name}</strong> },
        { label: 'Correu', render: (r) => r.email },
        { label: 'Telèfon', render: (r) => r.phone },
        { label: 'Zona', render: (r) => r.zone },
        { label: 'Estat', render: (r) => <span className={'tag ' + (r.status === 'actiu' ? 'ok' : r.status === 'baixa' ? 'bad' : 'warn')}>{r.status}</span> },
      ]}
    />
  )
}
