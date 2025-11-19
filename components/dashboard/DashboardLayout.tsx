'use client'

import { ReactNode } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useRouter } from 'next/navigation'
import { LogOut, Users, Home, Settings, Trophy, MessageCircle, Award } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()
  const router = useRouter()
  const pathname = usePathname()

  const handleLogout = () => {
    logout()
    router.push('/')
  }

  const navItems = [
    { href: '/dashboard', label: 'Dashboard', icon: Home },
    { href: '/dashboard/games', label: 'Games', icon: Trophy },
    { href: '/dashboard/players', label: 'Players', icon: Users },
    { href: '/dashboard/leaderboard', label: 'Leaderboard', icon: Award },
    { href: '/dashboard/messages', label: 'Messages', icon: MessageCircle },
    { href: '/dashboard/settings', label: 'Settings', icon: Settings },
  ]

  return (
    <div className="min-h-screen bg-poker-darker">
      {/* Enhanced Sidebar */}
      <aside className="fixed left-0 top-0 h-full w-64 bg-poker-dark-blue/90 backdrop-blur-md border-r border-poker-primary/30 p-6 shadow-poker-glow">
        <div className="mb-8">
          <h1 className="text-2xl font-bold poker-text-gradient-rainbow">POKEY</h1>
          <p className="text-poker-text-muted text-xs mt-1">Elite Poker Network</p>
        </div>

        <nav className="space-y-2 mb-8">
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = pathname === item.href
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${
                  isActive
                    ? 'bg-primary-gradient text-white shadow-primary-glow'
                    : 'text-poker-text-secondary hover:bg-poker-primary/10 hover:text-poker-text-primary hover:border hover:border-poker-primary/20'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </Link>
            )
          })}
        </nav>

        <div className="absolute bottom-6 left-6 right-6">
          <div className="poker-card p-4 mb-4 border border-poker-primary/20">
            <div className="text-poker-text-muted text-xs mb-1">Logged in as</div>
            <div className="text-poker-text-primary font-semibold truncate">{user?.name}</div>
            <div className="text-poker-text-muted text-xs capitalize mt-1">
              {user?.university.replace('-', ' ')}
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-poker-red hover:bg-poker-red/10 transition-all"
          >
            <LogOut className="w-5 h-5" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="ml-64 p-8">
        {children}
      </main>
    </div>
  )
}

