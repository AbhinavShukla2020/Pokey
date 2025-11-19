'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { useAuth } from '@/contexts/AuthContext'
import DashboardLayout from '@/components/dashboard/DashboardLayout'
import { Card, CardContent } from '@/components/ui/card'
import { Trophy, Award, TrendingUp, Users, Medal, Crown, Star, Target } from 'lucide-react'

const mockLeaderboard = [
  { rank: 1, name: 'Emma Wilson', university: 'Stanford', profit: 2240, games: 18, roi: 42, itm: 83, badge: '🥇' },
  { rank: 2, name: 'Alex Chen', university: 'MIT', profit: 1250, games: 20, roi: 25, itm: 60, badge: '🥈' },
  { rank: 3, name: 'Rachel Kim', university: 'Berkeley', profit: 1100, games: 16, roi: 22, itm: 69, badge: '🥉' },
  { rank: 4, name: 'Sarah Johnson', university: 'Stanford', profit: 795, games: 15, roi: 18, itm: 53, badge: '4' },
  { rank: 5, name: 'Jordan Taylor', university: 'MIT', profit: 850, games: 17, roi: 16, itm: 59, badge: '5' },
  { rank: 6, name: 'James Brown', university: 'Harvard', profit: 350, games: 14, roi: 10, itm: 50, badge: '6' },
  { rank: 7, name: 'David Park', university: 'Berkeley', profit: 585, games: 13, roi: 15, itm: 69, badge: '7' },
  { rank: 8, name: 'Chris Martinez', university: 'Harvard', profit: 220, games: 11, roi: 6, itm: 55, badge: '8' },
  { rank: 9, name: 'Lisa Zhang', university: 'MIT', profit: 1900, games: 19, roi: 32, itm: 74, badge: '9' },
  { rank: 10, name: 'Mike Davis', university: 'Stanford', profit: -240, games: 12, roi: -8, itm: 42, badge: '10' },
]

export default function LeaderboardPage() {
  const { user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && !user) {
      router.push('/')
    }
  }, [user, loading, router])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-poker-darker">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-poker-primary"></div>
      </div>
    )
  }

  if (!user) return null

  const getRankColor = (rank: number) => {
    if (rank === 1) return 'from-poker-gold to-poker-gold-light'
    if (rank === 2) return 'from-gray-300 to-gray-400'
    if (rank === 3) return 'from-poker-orange to-poker-orange-light'
    return 'from-poker-primary to-poker-primary-light'
  }

  const getRankIcon = (rank: number) => {
    if (rank === 1) return <Crown className="w-6 h-6 text-poker-gold" />
    if (rank === 2) return <Medal className="w-6 h-6 text-gray-300" />
    if (rank === 3) return <Medal className="w-6 h-6 text-poker-orange" />
    return <Star className="w-5 h-5 text-poker-primary" />
  }

  return (
    <DashboardLayout>
      <div className="space-y-8">
        {/* Header */}
        <div>
          <h1 className="text-4xl font-bold poker-text-gradient-rainbow mb-2">Leaderboard</h1>
          <p className="text-poker-text-muted">Top players across all universities</p>
        </div>

        {/* Top 3 Podium */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          {mockLeaderboard.slice(0, 3).map((player, index) => (
            <motion.div
              key={player.rank}
              initial={{ opacity: 0, y: 50 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.2 }}
              className={`relative ${index === 0 ? 'md:order-2 md:-mt-8' : index === 1 ? 'md:order-1' : 'md:order-3'}`}
            >
              <Card className={`poker-card p-6 text-center poker-card-hover ${
                index === 0 ? 'border-poker-gold/50 shadow-gold-glow' : ''
              }`}>
                <CardContent className="p-0">
                  <div className="flex justify-center mb-4">
                    {getRankIcon(player.rank)}
                  </div>
                  <div className="text-4xl mb-2">{player.badge}</div>
                  <h3 className="text-xl font-bold text-poker-text-primary mb-1">{player.name}</h3>
                  <p className="text-sm text-poker-text-muted mb-4 capitalize">{player.university}</p>
                  <div className="space-y-2">
                    <div className="text-2xl font-bold poker-text-gradient">+${player.profit.toLocaleString()}</div>
                    <div className="flex items-center justify-center gap-4 text-sm">
                      <div className="text-poker-text-secondary">
                        <TrendingUp className="w-4 h-4 inline mr-1" />
                        {player.roi}% ROI
                      </div>
                      <div className="text-poker-text-secondary">
                        <Target className="w-4 h-4 inline mr-1" />
                        {player.itm}% ITM
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>

        {/* Full Leaderboard */}
        <Card className="poker-card">
          <CardContent className="p-0">
            <div className="p-6 border-b border-poker-primary/20">
              <h2 className="text-2xl font-bold text-poker-text-primary">Full Rankings</h2>
            </div>
            <div className="divide-y divide-poker-primary/10">
              {mockLeaderboard.map((player, index) => (
                <motion.div
                  key={player.rank}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: index * 0.05 }}
                  className="p-6 hover:bg-poker-primary/5 transition-all"
                >
                  <div className="flex items-center gap-6">
                    {/* Rank */}
                    <div className="flex-shrink-0 w-12 text-center">
                      <div className={`text-2xl font-bold ${
                        player.rank <= 3 ? 'poker-text-gradient-gold' : 'poker-text-gradient'
                      }`}>
                        #{player.rank}
                      </div>
                    </div>

                    {/* Player Info */}
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="text-lg font-semibold text-poker-text-primary">{player.name}</h3>
                        {player.rank <= 3 && (
                          <Award className="w-4 h-4 text-poker-gold" />
                        )}
                      </div>
                      <div className="flex items-center gap-4 flex-wrap">
                        <span className="text-sm text-poker-text-muted capitalize">{player.university}</span>
                        <span className="text-sm text-poker-text-secondary">
                          <Users className="w-4 h-4 inline mr-1" />
                          {player.games} games
                        </span>
                        <span className={`text-sm ${
                          player.roi >= 20 ? 'text-poker-green' :
                          player.roi >= 0 ? 'text-poker-gold' :
                          'text-poker-red'
                        }`}>
                          <TrendingUp className="w-4 h-4 inline mr-1" />
                          {player.roi > 0 ? '+' : ''}{player.roi}% ROI
                        </span>
                      </div>
                    </div>

                    {/* Profit */}
                    <div className="text-right flex-shrink-0">
                      <div className={`text-2xl font-bold ${
                        player.profit >= 0 ? 'poker-text-gradient' : 'text-poker-red'
                      }`}>
                        {player.profit >= 0 ? '+' : ''}${Math.abs(player.profit).toLocaleString()}
                      </div>
                      <div className="text-xs text-poker-text-muted mt-1">
                        {player.itm}% ITM
                      </div>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Stats Summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            { label: 'Total Players', value: '2,547', icon: Users, color: 'text-poker-primary' },
            { label: 'Total Profit', value: '$125K+', icon: Trophy, color: 'text-poker-gold' },
            { label: 'Avg ROI', value: '+18%', icon: TrendingUp, color: 'text-poker-green' },
          ].map((stat, index) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 + index * 0.1 }}
            >
              <Card className="poker-card p-6 poker-card-hover">
                <CardContent className="p-0">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm text-poker-text-muted mb-2">{stat.label}</div>
                      <div className="text-3xl font-bold poker-text-gradient">{stat.value}</div>
                    </div>
                    <stat.icon className={`w-10 h-10 ${stat.color} opacity-50`} />
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  )
}

