import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile } from './types'
import type { Level } from './constants'

interface AuthCtx {
  session: Session | null
  profile: Profile | null
  loading: boolean
  can: (module: string, level?: Exclude<Level, 'none'>) => boolean
  isAdmin: boolean
  isMonitor: boolean
  reload: () => Promise<void>
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  const loadProfile = async (s: Session | null) => {
    if (!s) { setProfile(null); return }
    const { data } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle()
    setProfile(data as Profile | null)
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await loadProfile(data.session)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      setTimeout(() => loadProfile(s), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const isAdmin = profile?.role === 'admin' && profile.active
  const isMonitor = profile?.role === 'monitor'
  const can = (module: string, level: 'read' | 'write' = 'read') => {
    if (!profile || !profile.active) return false
    if (isAdmin) return true
    if (profile.role !== 'coordinador') return false
    const p = profile.permissions?.[module] ?? 'none'
    return p === 'write' || (p === 'read' && level === 'read')
  }

  return (
    <Ctx.Provider value={{ session, profile, loading, can, isAdmin, isMonitor, reload: () => loadProfile(session) }}>
      {children}
    </Ctx.Provider>
  )
}
