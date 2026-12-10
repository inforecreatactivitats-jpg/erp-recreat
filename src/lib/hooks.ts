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
