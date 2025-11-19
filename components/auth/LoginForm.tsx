'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { useAuth } from '@/contexts/AuthContext'
import { Mail, Lock, GraduationCap, User } from 'lucide-react'

const baseSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  university: z.string().optional(),
  name: z.string().optional(),
})

type FormData = z.infer<typeof baseSchema>

export default function LoginForm() {
  const [isLogin, setIsLogin] = useState(true)
  const { login, signup } = useAuth()
  const [isLoading, setIsLoading] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<FormData>({
    resolver: zodResolver(baseSchema),
    mode: 'onChange',
    defaultValues: {
      email: '',
      password: '',
      name: '',
      university: '',
    },
  })

  const onSubmit = async (data: FormData) => {
    // Manual validation for signup
    if (!isLogin) {
      if (!data.name || data.name.length < 2) {
        return
      }
      if (!data.university || data.university.length < 1) {
        return
      }
    }

    setIsLoading(true)
    try {
      if (isLogin) {
        await login(data.email, data.password)
      } else {
        if (data.name && data.university) {
          await signup(data.email, data.password, data.name, data.university)
        }
      }
    } catch (error: any) {
      console.error('Auth error:', error)
      const errorMessage = error?.message || 'An error occurred. Please try again.'
      alert(errorMessage)
    } finally {
      setIsLoading(false)
    }
  }

  const toggleMode = () => {
    setIsLogin(!isLogin)
    reset()
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      {!isLogin && (
        <div className="relative">
          <User className="absolute left-3 top-1/2 transform -translate-y-1/2 text-poker-text-muted w-5 h-5 z-10 pointer-events-none" />
          <input
            {...register('name')}
            type="text"
            placeholder="Full Name"
            className="poker-input w-full pl-11 pr-4"
            required={!isLogin}
          />
          {errors.name && (
            <p className="text-poker-red text-xs mt-1.5 ml-1">
              {errors.name.message || 'Name must be at least 2 characters'}
            </p>
          )}
        </div>
      )}

      <div className="relative">
        <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-poker-text-muted w-5 h-5 z-10 pointer-events-none" />
        <input
          {...register('email')}
          type="email"
          placeholder="Email"
          className="poker-input w-full pl-11 pr-4"
        />
        {errors.email && (
          <p className="text-poker-red text-xs mt-1.5 ml-1">{errors.email.message}</p>
        )}
      </div>

      <div className="relative">
        <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-poker-text-muted w-5 h-5 z-10 pointer-events-none" />
        <input
          {...register('password')}
          type="password"
          placeholder="Password"
          className="poker-input w-full pl-11 pr-4"
        />
        {errors.password && (
          <p className="text-poker-red text-xs mt-1.5 ml-1">{errors.password.message}</p>
        )}
      </div>

      {!isLogin && (
        <div className="relative">
          <GraduationCap className="absolute left-3 top-1/2 transform -translate-y-1/2 text-poker-text-muted w-5 h-5 z-10 pointer-events-none" />
          <select
            {...register('university')}
            className="poker-input w-full pl-11 pr-4 appearance-none cursor-pointer"
            required={!isLogin}
          >
            <option value="">Select University</option>
            <option value="stanford">Stanford University</option>
            <option value="mit">MIT</option>
            <option value="harvard">Harvard University</option>
            <option value="berkeley">UC Berkeley</option>
            <option value="other">Other</option>
          </select>
          {errors.university && (
            <p className="text-poker-red text-xs mt-1.5 ml-1">
              {errors.university.message || 'Please select your university'}
            </p>
          )}
        </div>
      )}

      <motion.button
        type="submit"
        disabled={isLoading}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        className="poker-button w-full disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isLoading ? (
          <span className="flex items-center justify-center">
            <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-white/30 mr-2"></div>
            {isLogin ? 'Signing in...' : 'Creating account...'}
          </span>
        ) : (
          isLogin ? 'Sign In' : 'Create Account'
        )}
      </motion.button>

      <div className="text-center">
        <button
          type="button"
          onClick={toggleMode}
          className="text-poker-text-muted hover:text-poker-text-primary text-sm transition-colors"
        >
          {isLogin ? (
            <>
              New to Pokey? <span className="font-semibold">Sign up</span>
            </>
          ) : (
            <>
              Already have an account? <span className="font-semibold">Sign in</span>
            </>
          )}
        </button>
      </div>
    </form>
  )
}
