'use client'

import { motion, AnimatePresence } from 'framer-motion'
import { X, Calendar, MapPin, Users, DollarSign, Clock, User, Trash2, Edit } from 'lucide-react'
import { format } from 'date-fns'
import { useState } from 'react'

interface Game {
  id: string
  title: string
  host: string
  location: string
  date: Date
  players: number
  maxPlayers: number
  buyIn: number
  gameType: string
  university: string
  description?: string
}

interface ManageGameModalProps {
  game: Game
  onClose: () => void
  onDelete?: (gameId: string) => void
}

export default function ManageGameModal({ game, onClose, onDelete }: ManageGameModalProps) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  const handleDelete = () => {
    if (onDelete) {
      onDelete(game.id)
      onClose()
    }
  }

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
                <span>You&apos;re hosting this game</span>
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
                    {game.maxPlayers - game.players} spot{game.maxPlayers - game.players !== 1 ? 's' : ''} remaining
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-4 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/10">
                <div className="w-12 h-12 rounded-lg bg-primary-gradient/20 flex items-center justify-center">
                  <DollarSign className="w-6 h-6 text-poker-primary" />
                </div>
                <div>
                  <div className="text-xs text-poker-text-muted mb-1">Buy-in</div>
                  <div className="text-base font-semibold poker-text-gradient">
                    ${game.buyIn}
                  </div>
                </div>
              </div>
            </div>

            {/* Description */}
            {game.description && (
              <div className="p-4 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/10">
                <h3 className="font-semibold text-poker-text-primary mb-2">Description</h3>
                <p className="text-poker-text-secondary leading-relaxed">{game.description}</p>
              </div>
            )}

            {/* Players List */}
            <div className="p-4 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/10">
              <h3 className="font-semibold text-poker-text-primary mb-4">Registered Players</h3>
              {game.players > 0 ? (
                <div className="space-y-2">
                  {[...Array(game.players)].map((_, i) => (
                    <div key={i} className="flex items-center gap-3 p-3 rounded-lg bg-poker-dark-blue/30">
                      <div className="w-8 h-8 rounded-full bg-primary-gradient/20 flex items-center justify-center">
                        <User className="w-4 h-4 text-poker-primary" />
                      </div>
                      <div className="flex-1">
                        <div className="text-sm font-semibold text-poker-text-primary">Player {i + 1}</div>
                        <div className="text-xs text-poker-text-muted">Joined {i + 1} day ago</div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-poker-text-muted">
                  No players have joined yet
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex gap-4 pt-4 border-t border-poker-primary/20">
              <button
                type="button"
                onClick={onClose}
                className="poker-button-secondary flex-1"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="px-6 py-3 rounded-lg border border-poker-red/30 text-poker-red hover:bg-poker-red/10 transition-all flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                Delete Game
              </button>
            </div>

            {/* Delete Confirmation */}
            {showDeleteConfirm && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-4 rounded-lg bg-poker-red/10 border border-poker-red/30"
              >
                <h4 className="font-semibold text-poker-red mb-2">Delete Game?</h4>
                <p className="text-sm text-poker-text-secondary mb-4">
                  Are you sure you want to delete &quot;{game.title}&quot;? This action cannot be undone.
                </p>
                <div className="flex gap-3">
                  <button
                    onClick={() => setShowDeleteConfirm(false)}
                    className="poker-button-secondary flex-1"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleDelete}
                    className="px-6 py-2 rounded-lg bg-poker-red text-white hover:bg-poker-red/90 transition-all"
                  >
                    Delete
                  </button>
                </div>
              </motion.div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}

