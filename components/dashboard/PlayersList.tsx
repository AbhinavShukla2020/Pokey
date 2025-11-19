'use client'

import { useState } from 'react'
import { motion } from 'framer-motion'
import { User, Trophy, TrendingUp, MessageCircle } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import MessageModal from './MessageModal'

interface Player {
  id: string
  name: string
  wins: number
  games: number
  winRate: number
  status: 'online' | 'offline'
  university: string
}

const mockPlayers: Player[] = [
  { id: '1', name: 'Alex Chen', wins: 12, games: 20, winRate: 60, status: 'online', university: 'stanford' },
  { id: '2', name: 'Sarah Johnson', wins: 8, games: 15, winRate: 53, status: 'online', university: 'stanford' },
  { id: '3', name: 'Mike Davis', wins: 5, games: 12, winRate: 42, status: 'offline', university: 'stanford' },
  { id: '4', name: 'Emma Wilson', wins: 15, games: 18, winRate: 83, status: 'online', university: 'stanford' },
  { id: '5', name: 'James Brown', wins: 7, games: 14, winRate: 50, status: 'online', university: 'stanford' },
]

export default function PlayersList() {
  const [players] = useState<Player[]>(mockPlayers)
  const [selectedPlayer, setSelectedPlayer] = useState<{ id: string; name: string } | null>(null)

  const handleMessage = (playerId: string, playerName: string) => {
    setSelectedPlayer({ id: playerId, name: playerName })
  }

  const handleCloseMessage = () => {
    setSelectedPlayer(null)
  }

  return (
    <div>
      <h2 className="text-2xl font-bold poker-text-gradient mb-6">Top Players</h2>
      <Card className="poker-card">
        <CardContent className="p-0">
          <div className="space-y-2">
            {players.map((player, index) => (
              <motion.div
                key={player.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.05 }}
                className="p-4 border-b border-poker-primary/10 last:border-0 hover:bg-poker-primary/5 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <div className="w-10 h-10 rounded-full bg-primary-gradient/20 flex items-center justify-center">
                        <User className="w-5 h-5 text-poker-primary" />
                      </div>
                      {player.status === 'online' && (
                        <div className="absolute bottom-0 right-0 w-3 h-3 bg-poker-green rounded-full border-2 border-poker-dark-blue"></div>
                      )}
                    </div>
                    <div>
                      <div className="font-semibold text-poker-text-primary">{player.name}</div>
                      <div className="text-xs text-poker-text-muted capitalize">
                        {player.university.replace('-', ' ')}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="flex items-center gap-1 poker-text-gradient text-sm">
                      <Trophy className="w-4 h-4" />
                      <span>{player.wins}W</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-xs text-poker-text-secondary">
                  <div className="flex items-center gap-1">
                    <TrendingUp className="w-3 h-3" />
                    <span>{player.winRate}% WR</span>
                  </div>
                  <div>{player.games} games</div>
                  <button 
                    onClick={() => handleMessage(player.id, player.name)}
                    className="ml-auto flex items-center gap-1 text-poker-text-muted hover:text-poker-primary transition-colors"
                  >
                    <MessageCircle className="w-3 h-3" />
                    <span>Message</span>
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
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

