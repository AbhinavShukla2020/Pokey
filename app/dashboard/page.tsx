'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import DashboardLayout from '@/components/dashboard/DashboardLayout'
import GamesList from '@/components/dashboard/GamesList'
import PlayersList from '@/components/dashboard/PlayersList'
import CreateGameModal from '@/components/dashboard/CreateGameModal'
import { Card, CardContent } from '@/components/ui/card'

type TabType = 'available' | 'my-games' | 'hosting'

export default function DashboardPage() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [activeTab, setActiveTab] = useState<TabType>('available')
  const [hostedGames, setHostedGames] = useState<any[]>([])

  useEffect(() => {
    if (!loading && !user) {
      router.push('/')
    }
  }, [user, loading, router])

  const handleGameCreated = async () => {
    // Reload games to show the newly created game
    if (user) {
      try {
        const { getGames } = await import('@/lib/supabase/games')
        const fetchedGames = await getGames({ hostId: user.id })
        // Convert to the format expected by GamesList
        const convertedGames = fetchedGames.map((game: any) => ({
          id: game.id,
          title: game.title,
          host: game.host?.name || user.name,
          location: game.location,
          date: new Date(`${game.date}T${game.time}`),
          players: game.players_count,
          maxPlayers: game.max_players,
          buyIn: Number(game.buy_in),
          gameType: game.game_type,
          university: game.university,
          description: game.description,
        }))
        setHostedGames(convertedGames)
        setActiveTab('hosting') // Switch to hosting tab after creating
      } catch (error) {
        console.error('Error loading created game:', error)
      }
    }
  }

  const handleDeleteHostedGame = async (gameId: string) => {
    try {
      const { deleteGame } = await import('@/lib/supabase/games')
      await deleteGame(gameId)
      setHostedGames(hostedGames.filter(game => game.id !== gameId))
    } catch (error: any) {
      console.error('Error deleting game:', error)
      alert(error.message || 'Failed to delete game. Please try again.')
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-poker-darker">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-poker-primary"></div>
      </div>
    )
  }

  if (!user) return null

  return (
    <DashboardLayout>
      <div className="space-y-8">
        {/* Header */}
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-4xl font-bold poker-text-gradient mb-2">
              Welcome back, {user.name}
            </h1>
            <p className="text-poker-text-muted capitalize">
              {user.university.replace('-', ' ')} • Ready to play?
            </p>
          </div>
          <button
            onClick={() => setShowCreateModal(true)}
            className="poker-button"
          >
            Host Game
          </button>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="poker-card p-6 hover:border-poker-primary/40 transition-all">
            <div className="text-poker-text-muted text-sm mb-2">Active Games</div>
            <div className="text-3xl font-bold poker-text-gradient">12</div>
          </div>
          <div className="poker-card p-6 hover:border-poker-primary/40 transition-all">
            <div className="text-poker-text-muted text-sm mb-2">Players Online</div>
            <div className="text-3xl font-bold poker-text-gradient">47</div>
          </div>
          <div className="poker-card p-6 hover:border-poker-primary/40 transition-all">
            <div className="text-poker-text-muted text-sm mb-2">Your Games</div>
            <div className="text-3xl font-bold poker-text-gradient">3</div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-4 border-b border-poker-primary/20">
          <button
            onClick={() => setActiveTab('available')}
            className={`px-6 py-3 border-b-2 transition-colors font-semibold ${
              activeTab === 'available'
                ? 'border-poker-primary text-poker-text-primary'
                : 'border-transparent text-poker-text-secondary hover:text-poker-text-primary'
            }`}
          >
            Available Games
          </button>
          <button
            onClick={() => setActiveTab('my-games')}
            className={`px-6 py-3 border-b-2 transition-colors font-semibold ${
              activeTab === 'my-games'
                ? 'border-poker-primary text-poker-text-primary'
                : 'border-transparent text-poker-text-secondary hover:text-poker-text-primary'
            }`}
          >
            My Games
          </button>
          <button
            onClick={() => setActiveTab('hosting')}
            className={`px-6 py-3 border-b-2 transition-colors font-semibold ${
              activeTab === 'hosting'
                ? 'border-poker-primary text-poker-text-primary'
                : 'border-transparent text-poker-text-secondary hover:text-poker-text-primary'
            }`}
          >
            Hosting
          </button>
        </div>

        {/* Tab Content */}
        <div>
          {activeTab === 'available' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2">
                <GamesList />
              </div>
              <div>
                <PlayersList />
              </div>
            </div>
          )}

          {activeTab === 'my-games' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2">
                <GamesList showMyGames={true} />
              </div>
              <div>
                <PlayersList />
              </div>
            </div>
          )}

          {activeTab === 'hosting' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2">
                <GamesList 
                  showHosting={true} 
                  hostedGames={hostedGames}
                  onDeleteHostedGame={handleDeleteHostedGame}
                />
              </div>
              <div>
                <PlayersList />
              </div>
            </div>
          )}
        </div>
      </div>

      {showCreateModal && (
        <CreateGameModal 
          onClose={() => setShowCreateModal(false)}
          onGameCreated={handleGameCreated}
        />
      )}
    </DashboardLayout>
  )
}
