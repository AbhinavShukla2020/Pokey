// Client-side only Supabase client
// This file must NEVER be imported on the server side
// All imports are dynamic to prevent server-side bundling

'use client'

// Use dynamic import to prevent server-side bundling
let supabaseClient: any = null
let initPromise: Promise<any> | null = null

async function initSupabase() {
  if (initPromise) return initPromise

  if (typeof window === 'undefined') {
    return null
  }

  initPromise = import('@supabase/supabase-js').then((module) => {
    const { createClient } = module
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''

    if (supabaseUrl && supabaseAnonKey && supabaseUrl.startsWith('http')) {
      supabaseClient = createClient(supabaseUrl, supabaseAnonKey)
    } else {
      supabaseClient = createClient('https://placeholder.supabase.co', 'placeholder-key')
    }
    return supabaseClient
  }).catch((error) => {
    console.error('Failed to initialize Supabase:', error)
    return null
  })

  return initPromise
}

export const getSupabase = async () => {
  if (typeof window === 'undefined') {
    return null
  }

  if (!supabaseClient) {
    await initSupabase()
  }

  return supabaseClient
}

// Don't initialize on module load - only when getSupabase is called
// This prevents any server-side execution
