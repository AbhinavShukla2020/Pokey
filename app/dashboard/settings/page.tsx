'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import DashboardLayout from '@/components/dashboard/DashboardLayout'
import { Card, CardContent } from '@/components/ui/card'
import { User, GraduationCap, Bell, Shield } from 'lucide-react'

export default function SettingsPage() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const [notifications, setNotifications] = useState(true)

  useEffect(() => {
    if (!loading && !user) {
      router.push('/')
    }
  }, [user, loading, router])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-poker-primary"></div>
      </div>
    )
  }

  if (!user) return null

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-3xl">
        <h1 className="text-4xl font-bold poker-text-gradient">Settings</h1>

        <Card className="poker-card">
          <CardContent className="p-6">
            <div className="flex items-center gap-3 mb-6">
              <User className="w-6 h-6 text-poker-primary" />
              <h2 className="text-2xl font-semibold text-poker-primary">Profile</h2>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-poker-text-secondary mb-2">Name</label>
                <input
                  type="text"
                  defaultValue={user.name}
                  className="poker-input w-full"
                />
              </div>
              <div>
                <label className="block text-poker-text-secondary mb-2">Email</label>
                <input
                  type="email"
                  defaultValue={user.email}
                  className="poker-input w-full"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="poker-card">
          <CardContent className="p-6">
            <div className="flex items-center gap-3 mb-6">
              <GraduationCap className="w-6 h-6 text-poker-primary" />
              <h2 className="text-2xl font-semibold text-poker-primary">University</h2>
            </div>
            <div>
              <label className="block text-poker-text-secondary mb-2">Your University</label>
              <select className="poker-input w-full">
                <option value="stanford">Stanford University</option>
                <option value="mit">MIT</option>
                <option value="harvard">Harvard University</option>
                <option value="berkeley">UC Berkeley</option>
                <option value="other">Other</option>
              </select>
              <p className="text-poker-text-muted text-sm mt-2">
                Change your university to connect with players from different campuses
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="poker-card">
          <CardContent className="p-6">
            <div className="flex items-center gap-3 mb-6">
              <Bell className="w-6 h-6 text-poker-primary" />
              <h2 className="text-2xl font-semibold text-poker-primary">Notifications</h2>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-poker-text-primary font-semibold">Email Notifications</div>
                <div className="text-poker-text-muted text-sm">Get notified about new games and messages</div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifications}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNotifications(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-poker-dark peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-poker-primary/20 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-poker-primary/30 after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-poker-primary"></div>
              </label>
            </div>
          </CardContent>
        </Card>

        <Card className="poker-card">
          <CardContent className="p-6">
            <div className="flex items-center gap-3 mb-6">
              <Shield className="w-6 h-6 text-poker-primary" />
              <h2 className="text-2xl font-semibold text-poker-primary">Privacy & Security</h2>
            </div>
            <div className="space-y-4">
              <button className="w-full text-left px-4 py-3 rounded-lg border border-poker-primary/30 hover:bg-poker-primary/10 transition-colors text-poker-text-primary">
                Change Password
              </button>
              <button className="w-full text-left px-4 py-3 rounded-lg border border-poker-primary/30 hover:bg-poker-primary/10 transition-colors text-poker-text-primary">
                Privacy Settings
              </button>
            </div>
          </CardContent>
        </Card>

        <div className="pt-4">
          <button className="poker-button w-full">
            Save Changes
          </button>
        </div>
      </div>
    </DashboardLayout>
  )
}

