'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import DashboardLayout from '@/components/dashboard/DashboardLayout'
import GamesList from '@/components/dashboard/GamesList'
import CreateGameModal from '@/components/dashboard/CreateGameModal'
import { useState } from 'react'

export default function GamesPage() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const [showCreateModal, setShowCreateModal] = useState(false)

  useEffect(() => {
    if (!loading && !user) {
      router.push('/')
    }
  }, [user, loading, router])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-poker-gold"></div>
      </div>
    )
  }

  if (!user) return null

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-4xl font-bold poker-text-gradient">Games</h1>
          <button
            onClick={() => setShowCreateModal(true)}
            className="poker-button"
          >
            Host Game
          </button>
        </div>
        <GamesList />
      </div>
      {showCreateModal && (
        <CreateGameModal onClose={() => setShowCreateModal(false)} />
      )}
    </DashboardLayout>
  )
}

