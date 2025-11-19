'use client'

import { motion, AnimatePresence } from 'framer-motion'
import { X, Calendar, MapPin, Users, DollarSign, Clock, User, Trophy, Info, TrendingUp } from 'lucide-react'
import { format } from 'date-fns'

interface Game {
  id: string
  title: string
  host: string
  location: string
  date: Date
  players: number
  maxPlayers: number
  buyIn: number
  smallBlind?: number
  bigBlind?: number
  gameType: string
  university: string
  description?: string
}

interface GameDetailsModalProps {
  game: Game
  onClose: () => void
  onJoin?: () => void
}

export default function GameDetailsModal({ game, onClose, onJoin }: GameDetailsModalProps) {
  const spotsRemaining = game.maxPlayers - game.players
  const isFull = spotsRemaining === 0

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        />

        {/* Modal */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          className="relative z-10 w-full max-w-3xl poker-card border-2 border-poker-primary/30 p-8 max-h-[90vh] overflow-y-auto"
        >
          <div className="flex justify-between items-start mb-6">
            <div>
              <h2 className="text-3xl font-bold poker-text-gradient mb-2">{game.title}</h2>
              <div className="flex items-center gap-2 text-poker-text-secondary">
                <User className="w-4 h-4" />
                <span>Hosted by {game.host}</span>
              </div>
            </div>
            <button
              onClick={onClose}
              className="text-poker-text-muted hover:text-poker-text-primary transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          <div className="space-y-6">
            {/* Game Info Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex items-center gap-3 p-4 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/10">
                <div className="w-12 h-12 rounded-lg bg-primary-gradient/20 flex items-center justify-center">
                  <Calendar className="w-6 h-6 text-poker-primary" />
                </div>
                <div>
                  <div className="text-xs text-poker-text-muted mb-1">Date & Time</div>
                  <div className="text-base font-semibold text-poker-text-primary">
                    {format(game.date, 'EEEE, MMMM d, yyyy')}
                  </div>
                  <div className="text-sm text-poker-text-secondary">
                    {format(game.date, 'h:mm a')}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-4 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/10">
                <div className="w-12 h-12 rounded-lg bg-primary-gradient/20 flex items-center justify-center">
                  <MapPin className="w-6 h-6 text-poker-primary" />
                </div>
                <div>
                  <div className="text-xs text-poker-text-muted mb-1">Location</div>
                  <div className="text-base font-semibold text-poker-text-primary">
                    {game.location}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-4 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/10">
                <div className="w-12 h-12 rounded-lg bg-primary-gradient/20 flex items-center justify-center">
                  <Users className="w-6 h-6 text-poker-primary" />
                </div>
                <div>
                  <div className="text-xs text-poker-text-muted mb-1">Players</div>
                  <div className="text-base font-semibold text-poker-text-primary">
                    {game.players}/{game.maxPlayers} players
                  </div>
                  <div className="text-sm text-poker-text-secondary">
                    {spotsRemaining} spot{spotsRemaining !== 1 ? 's' : ''} remaining
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-4 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/10">
                <div className="w-12 h-12 rounded-lg bg-primary-gradient/20 flex items-center justify-center">
                  <Clock className="w-6 h-6 text-poker-primary" />
                </div>
                <div>
                  <div className="text-xs text-poker-text-muted mb-1">Game Type</div>
                  <div className="text-base font-semibold text-poker-text-primary">
                    {game.gameType}
                  </div>
                </div>
              </div>
            </div>

            {/* Buy-in and Blinds */}
            <div className="space-y-4">
              <div className="p-6 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/20">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-lg bg-primary-gradient flex items-center justify-center">
                      <DollarSign className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <div className="text-sm text-poker-text-muted mb-1">Buy-in Amount</div>
                      <div className="text-3xl font-bold poker-text-gradient">${game.buyIn}</div>
                    </div>
                  </div>
                  {isFull && (
                    <div className="px-4 py-2 rounded-lg bg-poker-red/10 border border-poker-red/30 text-poker-red text-sm font-semibold">
                      Full
                    </div>
                  )}
                </div>
              </div>

              {(game.smallBlind || game.bigBlind) && (
                <div className="p-6 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/20">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-lg bg-primary-gradient/20 flex items-center justify-center">
                      <TrendingUp className="w-6 h-6 text-poker-primary" />
                    </div>
                    <div>
                      <div className="text-sm text-poker-text-muted mb-1">Blinds</div>
                      <div className="text-2xl font-bold text-poker-text-primary">
                        ${game.smallBlind?.toFixed(2) || 'N/A'} / ${game.bigBlind?.toFixed(2) || 'N/A'}
                      </div>
                      <div className="text-xs text-poker-text-secondary mt-1">Small Blind / Big Blind</div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Description */}
            {game.description && (
              <div className="p-4 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/10">
                <div className="flex items-center gap-2 mb-3">
                  <Info className="w-5 h-5 text-poker-primary" />
                  <h3 className="font-semibold text-poker-text-primary">Description</h3>
                </div>
                <p className="text-poker-text-secondary leading-relaxed">{game.description}</p>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex gap-4 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="poker-button-secondary flex-1"
              >
                Close
              </button>
              {onJoin && !isFull && (
                <button
                  type="button"
                  onClick={onJoin}
                  className="poker-button flex-1"
                >
                  Join Game
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}

