'use client'

import { motion, AnimatePresence } from 'framer-motion'
import { X, Calendar, MapPin, Users, DollarSign, Clock, User, CreditCard, AlertCircle } from 'lucide-react'
import { format } from 'date-fns'
import { useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'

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
}

interface JoinGameModalProps {
  game: Game
  onClose: () => void
  onJoinSuccess?: () => void
}

export default function JoinGameModal({ game, onClose, onJoinSuccess }: JoinGameModalProps) {
  const { user } = useAuth()
  const [isJoining, setIsJoining] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'venmo' | 'paypal'>('cash')

  const handleJoin = async () => {
    if (!user) {
      alert('You must be logged in to join a game')
      return
    }

    setIsJoining(true)
    try {
      const { joinGame } = await import('@/lib/supabase/games')
      
      await joinGame(game.id, user.id, paymentMethod)
      alert(`Successfully joined "${game.title}"!`)
      onJoinSuccess?.()
      onClose()
    } catch (error: any) {
      console.error('Error joining game:', error)
      alert(error.message || 'Failed to join game. Please try again.')
    } finally {
      setIsJoining(false)
    }
  }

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
          className="relative z-10 w-full max-w-2xl poker-card border-2 border-poker-primary/30 p-8 max-h-[90vh] overflow-y-auto"
        >
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-3xl font-bold poker-text-gradient">Join Game</h2>
            <button
              onClick={onClose}
              className="text-poker-text-muted hover:text-poker-text-primary transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          {/* Game Details */}
          <div className="space-y-6">
            {/* Game Title & Host */}
            <div>
              <h3 className="text-2xl font-bold text-poker-text-primary mb-2">{game.title}</h3>
              <div className="flex items-center gap-2 text-poker-text-secondary">
                <User className="w-4 h-4" />
                <span>Hosted by {game.host}</span>
              </div>
            </div>

            {/* Game Info Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex items-center gap-3 p-4 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/10">
                <div className="w-10 h-10 rounded-lg bg-primary-gradient/20 flex items-center justify-center">
                  <Calendar className="w-5 h-5 text-poker-primary" />
                </div>
                <div>
                  <div className="text-xs text-poker-text-muted mb-1">Date & Time</div>
                  <div className="text-sm font-semibold text-poker-text-primary">
                    {format(game.date, 'MMM d, yyyy')}
                  </div>
                  <div className="text-sm text-poker-text-secondary">
                    {format(game.date, 'h:mm a')}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-4 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/10">
                <div className="w-10 h-10 rounded-lg bg-primary-gradient/20 flex items-center justify-center">
                  <MapPin className="w-5 h-5 text-poker-primary" />
                </div>
                <div>
                  <div className="text-xs text-poker-text-muted mb-1">Location</div>
                  <div className="text-sm font-semibold text-poker-text-primary">
                    {game.location}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-4 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/10">
                <div className="w-10 h-10 rounded-lg bg-primary-gradient/20 flex items-center justify-center">
                  <Users className="w-5 h-5 text-poker-primary" />
                </div>
                <div>
                  <div className="text-xs text-poker-text-muted mb-1">Players</div>
                  <div className="text-sm font-semibold text-poker-text-primary">
                    {game.players}/{game.maxPlayers} players
                  </div>
                  <div className="text-xs text-poker-text-secondary">
                    {spotsRemaining} spot{spotsRemaining !== 1 ? 's' : ''} remaining
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-4 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/10">
                <div className="w-10 h-10 rounded-lg bg-primary-gradient/20 flex items-center justify-center">
                  <Clock className="w-5 h-5 text-poker-primary" />
                </div>
                <div>
                  <div className="text-xs text-poker-text-muted mb-1">Game Type</div>
                  <div className="text-sm font-semibold text-poker-text-primary">
                    {game.gameType}
                  </div>
                </div>
              </div>
            </div>

            {/* Buy-in Section */}
            <div className="p-6 rounded-lg bg-poker-dark-blue/50 border border-poker-primary/20">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-lg bg-primary-gradient flex items-center justify-center">
                    <DollarSign className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <div className="text-sm text-poker-text-muted mb-1">Buy-in Amount</div>
                    <div className="text-3xl font-bold poker-text-gradient">${game.buyIn}</div>
                  </div>
                </div>
              </div>

              {/* Payment Method Selection */}
              <div className="mt-4">
                <label className="block text-sm font-semibold text-poker-text-primary mb-3">
                  Payment Method
                </label>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { value: 'cash', label: 'Cash', icon: DollarSign },
                    { value: 'venmo', label: 'Venmo', icon: CreditCard },
                    { value: 'paypal', label: 'PayPal', icon: CreditCard },
                  ].map((method) => {
                    const Icon = method.icon
                    const isSelected = paymentMethod === method.value
                    return (
                      <button
                        key={method.value}
                        type="button"
                        onClick={() => setPaymentMethod(method.value as any)}
                        className={`p-4 rounded-lg border-2 transition-all ${
                          isSelected
                            ? 'border-poker-primary bg-poker-primary/10'
                            : 'border-poker-primary/20 hover:border-poker-primary/40'
                        }`}
                      >
                        <Icon className={`w-5 h-5 mb-2 ${isSelected ? 'text-poker-primary' : 'text-poker-text-muted'}`} />
                        <div className={`text-sm font-semibold ${isSelected ? 'text-poker-text-primary' : 'text-poker-text-secondary'}`}>
                          {method.label}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Warning if game is full */}
            {isFull && (
              <div className="flex items-start gap-3 p-4 rounded-lg bg-poker-red/10 border border-poker-red/30">
                <AlertCircle className="w-5 h-5 text-poker-red flex-shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-poker-red mb-1">Game is Full</div>
                  <div className="text-sm text-poker-text-secondary">
                    This game has reached its maximum capacity. You can join the waitlist or check back later.
                  </div>
                </div>
              </div>
            )}

            {/* Terms & Conditions */}
            <div className="p-4 rounded-lg bg-poker-dark-blue/30 border border-poker-primary/10">
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  id="terms"
                  className="mt-1 w-4 h-4 rounded border-poker-primary/30 bg-poker-dark-blue text-poker-primary focus:ring-poker-primary"
                />
                <label htmlFor="terms" className="text-sm text-poker-text-secondary">
                  I understand that the buy-in amount will be collected at the game location. 
                  I agree to follow all game rules and respect other players.
                </label>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-4 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="poker-button-secondary flex-1"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleJoin}
                disabled={isJoining || isFull}
                className="poker-button flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isJoining ? (
                  <span className="flex items-center justify-center gap-2">
                    <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-white/30"></div>
                    Joining...
                  </span>
                ) : isFull ? (
                  'Game Full'
                ) : (
                  `Join Game - $${game.buyIn}`
                )}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}

