import { useEffect, type ReactNode } from 'react'
import { WEEKDAYS } from '../lib/constants'

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className={'modal' + (wide ? ' wide' : '')} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="Tancar">×</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  return (
    <div className="weekdays">
      {[1, 2, 3, 4, 5, 6, 7].map((d) => (
        <button type="button" key={d} className={value.includes(d) ? 'on' : ''}
          onClick={() => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d].sort())}>
          {WEEKDAYS[d]}
        </button>
      ))}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

export function ErrorMsg({ error }: { error: string | null }) {
  return error ? <div className="error">{error}</div> : null
}

export const weekdaysText = (w?: number[] | null) => (w && w.length ? w.map((d) => WEEKDAYS[d]).join(' · ') : '—')
