'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { useAuth } from '@/contexts/AuthContext'
import DashboardLayout from '@/components/dashboard/DashboardLayout'
import GamesList from '@/components/dashboard/GamesList'
import CreateGameModal from '@/components/dashboard/CreateGameModal'
import { Card, CardContent } from '@/components/ui/card'
import { TrendingUp, Clock, Users, Zap, Calendar, Award } from 'lucide-react'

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
        {/* Enhanced Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <div>
            <h1 className="text-4xl font-bold poker-text-gradient-rainbow mb-2">
              Welcome back, {user.name}
            </h1>
            <p className="text-poker-text-muted capitalize flex items-center gap-2">
              <span>{user.university.replace('-', ' ')}</span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <div className="w-2 h-2 bg-poker-green rounded-full animate-pulse"></div>
                Ready to play?
              </span>
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => router.push('/dashboard/games')}
              className="poker-button-secondary"
            >
              Browse Games
            </button>
            <button
              onClick={() => setShowCreateModal(true)}
              className="poker-button shadow-primary-glow"
            >
              <Zap className="w-4 h-4 mr-2 inline" />
              Host Game
            </button>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
          {[
            { icon: Calendar, label: 'Upcoming Games', count: 3, color: 'text-poker-primary', bg: 'bg-poker-primary/10' },
            { icon: Users, label: 'Your Network', count: 24, color: 'text-poker-purple', bg: 'bg-poker-purple/10' },
            { icon: Award, label: 'Achievements', count: 5, color: 'text-poker-gold', bg: 'bg-poker-gold/10' },
          ].map((action, index) => (
            <motion.div
              key={action.label}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.1 }}
            >
              <Card className="poker-card p-4 poker-card-hover cursor-pointer">
                <CardContent className="p-0 flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-lg ${action.bg} flex items-center justify-center`}>
                    <action.icon className={`w-6 h-6 ${action.color}`} />
                  </div>
                  <div className="flex-1">
                    <div className="text-sm text-poker-text-muted">{action.label}</div>
                    <div className="text-2xl font-bold poker-text-gradient">{action.count}</div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>

        {/* Enhanced Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            { 
              label: 'Active Games', 
              value: '12', 
              change: '+3', 
              icon: '🎮',
              gradient: 'primary-gradient',
              glow: 'primary-glow'
            },
            { 
              label: 'Players Online', 
              value: '47', 
              change: '+12', 
              icon: '👥',
              gradient: 'purple-gradient',
              glow: 'purple-glow'
            },
            { 
              label: 'Your Games', 
              value: '3', 
              change: '+1', 
              icon: '🏆',
              gradient: 'gold-gradient',
              glow: 'gold-glow'
            },
            { 
              label: 'Total Profit', 
              value: '$1,250', 
              change: '+$320', 
              icon: '💰',
              gradient: 'blue-gradient',
              glow: 'blue-glow'
            },
          ].map((stat, index) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.1 }}
              className="poker-card p-6 hover:border-poker-primary/40 transition-all poker-card-hover relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-20 h-20 opacity-10">
                <div className={`w-full h-full rounded-full blur-2xl ${
                  stat.gradient === 'primary-gradient' ? 'bg-primary-gradient' :
                  stat.gradient === 'purple-gradient' ? 'bg-purple-gradient' :
                  stat.gradient === 'gold-gradient' ? 'bg-gold-gradient' :
                  'bg-blue-gradient'
                }`}></div>
              </div>
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-3xl">{stat.icon}</div>
                  <div className={`text-xs px-2 py-1 rounded-full bg-poker-green/20 text-poker-green border border-poker-green/30`}>
                    {stat.change}
                  </div>
                </div>
                <div className="text-poker-text-muted text-sm mb-2">{stat.label}</div>
                <div className={`text-3xl font-bold ${
                  stat.gradient === 'primary-gradient' ? 'poker-text-gradient' :
                  stat.gradient === 'purple-gradient' ? 'poker-text-gradient-purple' :
                  stat.gradient === 'gold-gradient' ? 'poker-text-gradient-gold' :
                  'poker-text-gradient'
                }`}>{stat.value}</div>
              </div>
            </motion.div>
          ))}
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
            <GamesList />
          )}

          {activeTab === 'my-games' && (
            <GamesList showMyGames={true} />
          )}

          {activeTab === 'hosting' && (
            <GamesList 
              showHosting={true} 
              hostedGames={hostedGames}
              onDeleteHostedGame={handleDeleteHostedGame}
            />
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
