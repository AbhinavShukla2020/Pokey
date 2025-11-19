'use client'

import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { useRouter } from 'next/navigation'

interface User {
  id: string
  email: string
  name: string
  university: string
}

interface AuthContextType {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  signup: (email: string, password: string, name: string, university: string) => Promise<void>
  logout: () => Promise<void>
  resendConfirmationEmail: (email: string) => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    // Only run on client side
    if (typeof window === 'undefined') {
      setLoading(false)
      return
    }

    let mounted = true

    // Initialize and check for existing session
    const setupAuth = async () => {
      try {
        const { getSupabase } = await import('@/lib/supabase/client')
        const supabase = await getSupabase()
        
        if (!supabase || !mounted) {
          if (mounted) setLoading(false)
          return
        }

        // Check for existing session with timeout
        try {
          const sessionPromise = supabase.auth.getSession()
          const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Timeout')), 3000)
          )
          
          const { data: { session } } = await Promise.race([sessionPromise, timeoutPromise]) as any
          
          if (mounted && session?.user) {
            await fetchUserProfile(session.user.id)
          }
        } catch (error) {
          console.error('Error checking user:', error)
        } finally {
          if (mounted) setLoading(false)
        }

        // Listen for auth changes
        if (mounted && supabase) {
          try {
            const {
              data: { subscription },
            } = supabase.auth.onAuthStateChange((_event: string, session: any) => {
              if (mounted) {
                if (session?.user) {
                  fetchUserProfile(session.user.id)
                } else {
                  setUser(null)
                }
              }
            })

            return () => {
              if (subscription) {
                subscription.unsubscribe()
              }
            }
          } catch (error) {
            console.error('Error setting up auth listener:', error)
          }
        }
      } catch (error) {
        console.error('Error setting up auth:', error)
        if (mounted) setLoading(false)
      }
    }

    setupAuth()

    return () => {
      mounted = false
    }
  }, [])


  const fetchUserProfile = async (userId: string) => {
    try {
      const { getSupabase } = await import('@/lib/supabase/client')
      const supabase = await getSupabase()
      if (!supabase) return

      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', userId)
        .single()

      if (error) throw error

      if (data) {
        setUser({
          id: data.id,
          email: data.email,
          name: data.name,
          university: data.university,
        })
      }
    } catch (error) {
      console.error('Error fetching user profile:', error)
    }
  }

  const login = async (email: string, password: string) => {
    try {
      const { getSupabase } = await import('@/lib/supabase/client')
      const supabase = await getSupabase()
      if (!supabase) throw new Error('Supabase not initialized')

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) throw error

      if (data.user) {
        await fetchUserProfile(data.user.id)
        router.push('/dashboard')
      }
    } catch (error: any) {
      console.error('Login error:', error)
      throw new Error(error.message || 'Failed to login')
    }
  }

  const signup = async (email: string, password: string, name: string, university: string) => {
    try {
      const { getSupabase } = await import('@/lib/supabase/client')
      const supabase = await getSupabase()
      if (!supabase) throw new Error('Supabase not initialized')

      // Create auth user with metadata
      // Note: If email confirmation is disabled in Supabase, user will be automatically confirmed
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: typeof window !== 'undefined' ? `${window.location.origin}/auth/callback?next=/dashboard` : undefined,
          data: {
            name,
            university,
          },
        },
      })

      if (authError) {
        // Check if user already exists
        if (authError.message?.includes('already registered') || 
            authError.message?.includes('User already registered') ||
            authError.code === 'signup_disabled' ||
            authError.message?.toLowerCase().includes('already')) {
          // Try to resend confirmation email if user exists but is unconfirmed
          try {
            const { error: resendError } = await supabase.auth.resend({
              type: 'signup',
              email: email,
              options: {
                emailRedirectTo: typeof window !== 'undefined' ? `${window.location.origin}/auth/callback?next=/dashboard` : undefined,
              }
            })
            if (!resendError) {
              throw new Error('An account with this email already exists. A new confirmation email has been sent. Please check your email.')
            }
          } catch (resendErr) {
            // If resend fails, show the original error
          }
          throw new Error('An account with this email already exists. Please log in instead, or delete the old account from Supabase dashboard.')
        }
        throw authError
      }

      if (!authData.user) {
        throw new Error('Failed to create user')
      }

      // Check if user needs email confirmation
      if (authData.user && !authData.session) {
        // User needs to confirm email - show message with resend option
        const shouldResend = confirm('Please check your email to confirm your account. Did you not receive the email? Click OK to resend.')
        if (shouldResend) {
          try {
            const { error: resendError } = await supabase.auth.resend({
              type: 'signup',
              email: email,
              options: {
                emailRedirectTo: typeof window !== 'undefined' ? `${window.location.origin}/auth/callback?next=/dashboard` : undefined,
              }
            })
            if (resendError) {
              alert('Error resending email: ' + resendError.message)
            } else {
              alert('Confirmation email has been resent. Please check your email (including spam folder).')
            }
          } catch (resendErr: any) {
            alert('Error resending email: ' + (resendErr?.message || 'Unknown error'))
          }
        }
        return
      }

      // If user is automatically confirmed (email confirmation disabled)
      if (authData.session) {
        // Wait a moment for the trigger to create the profile, then update it with full data
        await new Promise(resolve => setTimeout(resolve, 500))

        // Update user profile with the correct data (trigger creates it, we update it)
        const { error: profileError } = await supabase
          .from('users')
          .update({
            name,
            university,
          })
          .eq('id', authData.user.id)

        if (profileError) {
          // If update fails, try insert (in case trigger didn't fire)
          const { error: insertError } = await supabase
            .from('users')
            .insert({
              id: authData.user.id,
              email,
              name,
              university,
            })
          if (insertError) {
            console.error('Profile creation error:', insertError)
            // Don't throw - user is created, profile will be created by trigger
          }
        }

        // Fetch the created profile
        await fetchUserProfile(authData.user.id)
        router.push('/dashboard')
      }
    } catch (error: any) {
      console.error('Signup error:', error)
      throw new Error(error.message || 'Failed to sign up')
    }
  }

  const resendConfirmationEmail = async (email: string) => {
    try {
      const { getSupabase } = await import('@/lib/supabase/client')
      const supabase = await getSupabase()
      if (!supabase) throw new Error('Supabase not initialized')

      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email,
        options: {
          emailRedirectTo: typeof window !== 'undefined' ? `${window.location.origin}/auth/callback?next=/dashboard` : undefined,
        }
      })

      if (error) throw error
    } catch (error: any) {
      console.error('Resend confirmation email error:', error)
      throw new Error(error.message || 'Failed to resend confirmation email')
    }
  }

  const logout = async () => {
    try {
      const { getSupabase } = await import('@/lib/supabase/client')
      const supabase = await getSupabase()
      
      if (!supabase) {
        setUser(null)
        router.push('/')
        return
      }

      const { error } = await supabase.auth.signOut()
      if (error) throw error
      setUser(null)
      router.push('/')
    } catch (error: any) {
      console.error('Logout error:', error)
      throw new Error(error.message || 'Failed to logout')
    }
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, logout, resendConfirmationEmail }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
