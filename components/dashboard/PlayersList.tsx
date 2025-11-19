'use client'

import { useState, useMemo } from 'react'
import { motion } from 'framer-motion'
import { User, Trophy, TrendingUp, MessageCircle, Search, Filter, Award, Users, Target, ArrowUpDown, DollarSign, TrendingDown } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import MessageModal from './MessageModal'
import { universities, getUniversityById } from '@/lib/universities'

interface Player {
  id: string
  name: string
  totalProfit: number // Total profit/loss in dollars
  games: number
  roi: number // Return on Investment percentage
  itm: number // In The Money percentage (for tournaments)
  status: 'online' | 'offline'
  university: string
}

const mockPlayers: Player[] = [
  { id: '1', name: 'Alex Chen', totalProfit: 1250, games: 20, roi: 25, itm: 60, status: 'online', university: 'stanford' },
  { id: '2', name: 'Sarah Johnson', totalProfit: 795, games: 15, roi: 18, itm: 53, status: 'online', university: 'stanford' },
  { id: '3', name: 'Mike Davis', totalProfit: -240, games: 12, roi: -8, itm: 42, status: 'offline', university: 'stanford' },
  { id: '4', name: 'Emma Wilson', totalProfit: 2240, games: 18, roi: 42, itm: 83, status: 'online', university: 'stanford' },
  { id: '5', name: 'James Brown', totalProfit: 350, games: 14, roi: 10, itm: 50, status: 'online', university: 'stanford' },
  { id: '6', name: 'Rachel Kim', totalProfit: 1100, games: 16, roi: 22, itm: 69, status: 'online', university: 'berkeley' },
  { id: '7', name: 'David Park', totalProfit: 585, games: 13, roi: 15, itm: 69, status: 'offline', university: 'berkeley' },
  { id: '8', name: 'Lisa Zhang', totalProfit: 1900, games: 19, roi: 32, itm: 74, status: 'online', university: 'mit' },
  { id: '9', name: 'Chris Martinez', totalProfit: 220, games: 11, roi: 6, itm: 55, status: 'online', university: 'harvard' },
  { id: '10', name: 'Jordan Taylor', totalProfit: 850, games: 17, roi: 16, itm: 59, status: 'offline', university: 'mit' },
]

type SortOption = 'profit' | 'roi' | 'games' | 'name'

export default function PlayersList() {
  const [players] = useState<Player[]>(mockPlayers)
  const [selectedPlayer, setSelectedPlayer] = useState<{ id: string; name: string } | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedUniversity, setSelectedUniversity] = useState<string>('all')
  const [sortBy, setSortBy] = useState<SortOption>('profit')
  const [sortAscending, setSortAscending] = useState(false)

  const handleMessage = (playerId: string, playerName: string) => {
    setSelectedPlayer({ id: playerId, name: playerName })
  }

  const handleCloseMessage = () => {
    setSelectedPlayer(null)
  }

  const handleSort = (option: SortOption) => {
    if (sortBy === option) {
      setSortAscending(!sortAscending)
    } else {
      setSortBy(option)
      setSortAscending(false)
    }
  }

  const filteredAndSortedPlayers = useMemo(() => {
    let filtered = players.filter(player => {
      const matchesSearch = player.name.toLowerCase().includes(searchQuery.toLowerCase())
      const matchesUniversity = selectedUniversity === 'all' || player.university === selectedUniversity
      return matchesSearch && matchesUniversity
    })

    filtered.sort((a, b) => {
      let comparison = 0
      switch (sortBy) {
        case 'profit':
          comparison = b.totalProfit - a.totalProfit
          break
        case 'roi':
          comparison = b.roi - a.roi
          break
        case 'games':
          comparison = b.games - a.games
          break
        case 'name':
          comparison = a.name.localeCompare(b.name)
          break
      }
      return sortAscending ? -comparison : comparison
    })

    return filtered
  }, [players, searchQuery, selectedUniversity, sortBy, sortAscending])

  const stats = useMemo(() => {
    const totalPlayers = filteredAndSortedPlayers.length
    const onlinePlayers = filteredAndSortedPlayers.filter(p => p.status === 'online').length
    const avgROI = filteredAndSortedPlayers.length > 0
      ? Math.round(filteredAndSortedPlayers.reduce((sum, p) => sum + p.roi, 0) / filteredAndSortedPlayers.length)
      : 0
    const totalProfit = filteredAndSortedPlayers.reduce((sum, p) => sum + p.totalProfit, 0)
    return { totalPlayers, onlinePlayers, avgROI, totalProfit }
  }, [filteredAndSortedPlayers])

  const getRankIcon = (index: number) => {
    if (index === 0) return '🥇'
    if (index === 1) return '🥈'
    if (index === 2) return '🥉'
    return `#${index + 1}`
  }

  const getROIColor = (roi: number) => {
    if (roi >= 20) return 'text-poker-green'
    if (roi >= 0) return 'text-poker-gold'
    return 'text-poker-red'
  }

  const formatProfit = (profit: number) => {
    const sign = profit >= 0 ? '+' : ''
    return `${sign}$${Math.abs(profit).toLocaleString()}`
  }

  return (
    <div className="space-y-6">
      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <Card className="poker-card">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-poker-text-muted text-xs mb-1">Total Players</div>
                  <div className="text-2xl font-bold poker-text-gradient">{stats.totalPlayers}</div>
                </div>
                <Users className="w-8 h-8 text-poker-primary/50" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <Card className="poker-card">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-poker-text-muted text-xs mb-1">Online Now</div>
                  <div className="text-2xl font-bold text-poker-green">{stats.onlinePlayers}</div>
                </div>
                <div className="w-8 h-8 bg-poker-green/20 rounded-full flex items-center justify-center">
                  <div className="w-3 h-3 bg-poker-green rounded-full"></div>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
        >
          <Card className="poker-card">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-poker-text-muted text-xs mb-1">Avg ROI</div>
                  <div className={`text-2xl font-bold ${stats.avgROI >= 0 ? 'poker-text-gradient-gold' : 'text-poker-red'}`}>
                    {stats.avgROI > 0 ? '+' : ''}{stats.avgROI}%
                  </div>
                </div>
                <Target className="w-8 h-8 text-poker-gold/50" />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
        >
          <Card className="poker-card">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-poker-text-muted text-xs mb-1">Total Profit</div>
                  <div className={`text-2xl font-bold ${stats.totalProfit >= 0 ? 'poker-text-gradient' : 'text-poker-red'}`}>
                    {formatProfit(stats.totalProfit)}
                  </div>
                </div>
                <DollarSign className="w-8 h-8 text-poker-primary/50" />
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Search and Filters */}
      <Card className="poker-card">
        <CardContent className="p-4">
          <div className="flex flex-col md:flex-row gap-4">
            {/* Search */}
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-poker-text-muted" />
              <input
                type="text"
                placeholder="Search players..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 poker-input"
              />
            </div>

            {/* University Filter */}
            <div className="relative">
              <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-poker-text-muted" />
              <select
                value={selectedUniversity}
                onChange={(e) => setSelectedUniversity(e.target.value)}
                className="pl-10 pr-8 py-2 poker-input appearance-none cursor-pointer"
              >
                <option value="all">All Universities</option>
                {universities.map(uni => (
                  <option key={uni.id} value={uni.id}>{uni.shortName}</option>
                ))}
              </select>
            </div>

            {/* Sort Options */}
            <div className="flex gap-2">
              <button
                onClick={() => handleSort('profit')}
                className={`px-4 py-2 rounded-lg border transition-all flex items-center gap-2 ${
                  sortBy === 'profit'
                    ? 'border-poker-primary bg-poker-primary/10 text-poker-primary'
                    : 'border-poker-primary/20 text-poker-text-secondary hover:border-poker-primary/40'
                }`}
              >
                <DollarSign className="w-4 h-4" />
                <span className="text-sm">Profit</span>
                {sortBy === 'profit' && (
                  <ArrowUpDown className={`w-3 h-3 transition-transform ${sortAscending ? 'rotate-180' : ''}`} />
                )}
              </button>
              <button
                onClick={() => handleSort('roi')}
                className={`px-4 py-2 rounded-lg border transition-all flex items-center gap-2 ${
                  sortBy === 'roi'
                    ? 'border-poker-primary bg-poker-primary/10 text-poker-primary'
                    : 'border-poker-primary/20 text-poker-text-secondary hover:border-poker-primary/40'
                }`}
              >
                <TrendingUp className="w-4 h-4" />
                <span className="text-sm">ROI</span>
                {sortBy === 'roi' && (
                  <ArrowUpDown className={`w-3 h-3 transition-transform ${sortAscending ? 'rotate-180' : ''}`} />
                )}
              </button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Players List */}
      <Card className="poker-card">
        <CardContent className="p-0">
          {filteredAndSortedPlayers.length === 0 ? (
            <div className="p-12 text-center">
              <Users className="w-12 h-12 text-poker-text-muted mx-auto mb-4" />
              <div className="text-poker-text-muted">No players found</div>
            </div>
          ) : (
            <div className="divide-y divide-poker-primary/10">
              {filteredAndSortedPlayers.map((player, index) => {
                const university = getUniversityById(player.university)
                return (
                  <motion.div
                    key={player.id}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.03 }}
                    className="p-6 hover:bg-poker-primary/5 transition-all group"
                  >
                    <div className="flex items-center gap-4">
                      {/* Rank */}
                      <div className="flex-shrink-0 w-12 text-center">
                        <div className="text-lg font-bold poker-text-gradient">
                          {getRankIcon(index)}
                        </div>
                      </div>

                      {/* Avatar */}
                      <div className="relative flex-shrink-0">
                        <div 
                          className="w-14 h-14 rounded-full bg-primary-gradient/20 flex items-center justify-center border-2"
                          style={{ borderColor: university?.color || 'rgba(16, 185, 129, 0.3)' }}
                        >
                          <User className="w-7 h-7 text-poker-primary" />
                        </div>
                        {player.status === 'online' && (
                          <div className="absolute bottom-0 right-0 w-4 h-4 bg-poker-green rounded-full border-2 border-poker-dark-blue shadow-lg"></div>
                        )}
                      </div>

                      {/* Player Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3 mb-2">
                          <h3 className="font-semibold text-lg text-poker-text-primary truncate">
                            {player.name}
                          </h3>
                          {index < 3 && (
                            <Award className="w-4 h-4 text-poker-gold flex-shrink-0" />
                          )}
                        </div>
                        <div className="flex items-center gap-4 flex-wrap">
                          <div 
                            className="text-xs px-2 py-1 rounded-full border"
                            style={{ 
                              color: university?.color || '#10b981',
                              borderColor: `${university?.color || '#10b981'}40`,
                              backgroundColor: `${university?.color || '#10b981'}10`
                            }}
                          >
                            {university?.shortName || player.university}
                          </div>
                          <div className="flex items-center gap-1 text-sm">
                            {player.roi >= 0 ? (
                              <TrendingUp className="w-4 h-4 text-poker-green" />
                            ) : (
                              <TrendingDown className="w-4 h-4 text-poker-red" />
                            )}
                            <span className={getROIColor(player.roi)}>
                              {player.roi > 0 ? '+' : ''}{player.roi}% ROI
                            </span>
                          </div>
                          <div className="text-sm text-poker-text-secondary">
                            {player.itm}% ITM
                          </div>
                          <div className="text-sm text-poker-text-secondary">
                            {player.games} games
                          </div>
                        </div>
                      </div>

                      {/* Stats */}
                      <div className="flex items-center gap-6 flex-shrink-0">
                        <div className="text-right">
                          <div className={`flex items-center gap-2 text-lg font-bold ${player.totalProfit >= 0 ? 'poker-text-gradient' : 'text-poker-red'}`}>
                            {player.totalProfit >= 0 ? (
                              <DollarSign className="w-5 h-5" />
                            ) : (
                              <TrendingDown className="w-5 h-5" />
                            )}
                            <span>{formatProfit(player.totalProfit)}</span>
                          </div>
                          <div className="text-xs text-poker-text-muted mt-1">
                            {formatProfit(Math.round(player.totalProfit / player.games))}/game
                          </div>
                        </div>

                        {/* Message Button */}
                        <button
                          onClick={() => handleMessage(player.id, player.name)}
                          className="px-4 py-2 rounded-lg border border-poker-primary/20 text-poker-text-secondary hover:border-poker-primary hover:text-poker-primary hover:bg-poker-primary/10 transition-all flex items-center gap-2 group-hover:border-poker-primary/40"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span className="text-sm">Message</span>
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Message Modal */}
      {selectedPlayer && (
        <MessageModal
          playerName={selectedPlayer.name}
          playerId={selectedPlayer.id}
          onClose={handleCloseMessage}
        />
      )}
    </div>
  )
}

