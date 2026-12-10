import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import type { Monitor, School } from './types'

export function useSchools() {
  const [schools, setSchools] = useState<School[]>([])
  useEffect(() => {
    supabase.from('schools').select('*').order('name').then(({ data }) => setSchools((data ?? []) as School[]))
  }, [])
  return schools
}

export function useMonitors() {
  const [monitors, setMonitors] = useState<Monitor[]>([])
  useEffect(() => {
    supabase.from('monitors').select('*').order('full_name').then(({ data }) => setMonitors((data ?? []) as Monitor[]))
  }, [])
  return monitors
}

export interface ActivityOpt { id: string; label: string; school_id: string; name: string; school: string }
export function useActivityOptions() {
  const [list, setList] = useState<ActivityOpt[]>([])
  useEffect(() => {
    supabase.from('activities').select('id,name,school_id,schools(name)').eq('active', true).then(({ data }) => {
      const rows = (data ?? []) as unknown as { id: string; name: string; school_id: string; schools: { name: string } | null }[]
      setList(rows.map((a) => ({ id: a.id, name: a.name, school_id: a.school_id, school: a.schools?.name ?? '', label: `${a.schools?.name ?? ''} · ${a.name}` }))
        .sort((a, b) => a.label.localeCompare(b.label)))
    })
  }, [])
  return list
}

export interface ProfileOpt { id: string; full_name: string | null; email: string; role: string }
export function useProfiles() {
  const [list, setList] = useState<ProfileOpt[]>([])
  useEffect(() => {
    supabase.rpc('staff_list').then(({ data }) => setList((data ?? []) as ProfileOpt[]))
  }, [])
  return list
}

export const eur = (n: number | string | null | undefined) =>
  n == null || n === '' ? '' : Number(n).toLocaleString('ca-ES', { style: 'currency', currency: 'EUR' })

export function downloadCSV(name: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: unknown) => {
    const s = v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v)
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = '﻿' + rows.map((r) => r.map(esc).join(';')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

export const MONTHS_COURSE = ['2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01', '2027-05-01', '2027-06-01']
export const MONTH_NAMES = ['Gener', 'Febrer', 'Març', 'Abril', 'Maig', 'Juny', 'Juliol', 'Agost', 'Setembre', 'Octubre', 'Novembre', 'Desembre']
export const monthLabel = (iso: string) => `${MONTH_NAMES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`
export const currentMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01` }
