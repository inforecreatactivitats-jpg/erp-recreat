import type { Level, Role } from './constants'

export interface Profile {
  id: string
  email: string
  full_name: string | null
  role: Role
  permissions: Record<string, Level>
  school_ids: string[] | null
  monitor_id: string | null
  active: boolean
}
export interface School {
  id: string; name: string; town: string | null; zone: string | null
  contact_name: string | null; contact_email: string | null; contact_phone: string | null
  notes: string | null; active: boolean
  billing_type?: string | null; vat_rate?: number | null
}
export interface Monitor {
  id: string; full_name: string; email: string | null; phone: string | null; dni: string | null
  birth_date: string | null; address: string | null; iban: string | null; ss_number: string | null
  zone: string | null; status: string; notes: string | null
  hourly_rate?: number | null; pay_mode?: string | null; start_date?: string | null
}
export interface Activity {
  id: string; school_id: string; name: string; kind: string; course: string
  weekdays: number[]; start_time: string | null; end_time: string | null; schedule_text: string | null
  groups: string | null; start_date: string | null; end_date: string | null; price_month: number | null
  notes: string | null; active: boolean
  schools?: { name: string }
  activity_monitors?: { role: string; monitors: { id: string; full_name: string } }[]
}
export interface Student {
  id: string; school_id: string; first_name: string; last_name: string | null; grade: string | null
  guardian_name: string | null; phones: string | null; email: string | null; allergies: string | null; notes: string | null
  schools?: { name: string }
}
export interface Enrollment {
  id: string; activity_id: string; student_id: string; weekdays: number[] | null
  start_date: string; end_date: string | null; notes: string | null
  students?: Student
}
export interface Session {
  id: string; activity_id: string; date: string; monitor_id: string | null; cancelled: boolean; notes: string | null
}
