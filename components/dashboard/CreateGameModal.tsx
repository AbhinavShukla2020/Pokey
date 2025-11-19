'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { X, Calendar, MapPin, Users, DollarSign, Clock, TrendingUp } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'

const gameSchema = z.object({
  title: z.string().min(3, 'Title must be at least 3 characters'),
  location: z.string().min(3, 'Location is required'),
  date: z.string().min(1, 'Date is required'),
  time: z.string().min(1, 'Time is required'),
  maxPlayers: z.number().min(2).max(10),
  buyIn: z.number().min(1),
  smallBlind: z.number().min(0.01).optional(),
  bigBlind: z.number().min(0.01).optional(),
  gameType: z.string().min(1, 'Game type is required'),
  description: z.string().optional(),
}).refine((data) => {
  // If big blind is provided, small blind must also be provided
  if (data.bigBlind && !data.smallBlind) {
    return false
  }
  // If small blind is provided, big blind must also be provided
  if (data.smallBlind && !data.bigBlind) {
    return false
  }
  // Big blind must be >= small blind
  if (data.smallBlind && data.bigBlind && data.bigBlind < data.smallBlind) {
    return false
  }
  return true
}, {
  message: 'Big blind must be greater than or equal to small blind',
  path: ['bigBlind']
})

type GameFormData = z.infer<typeof gameSchema>

interface CreateGameModalProps {
  onClose: () => void
  onGameCreated?: (gameData: GameFormData) => void
}

export default function CreateGameModal({ onClose, onGameCreated }: CreateGameModalProps) {
  const { user } = useAuth()
  const [isSubmitting, setIsSubmitting] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<GameFormData>({
    resolver: zodResolver(gameSchema),
    defaultValues: {
      maxPlayers: 8,
      buyIn: 25,
      smallBlind: 0.50,
      bigBlind: 1.00,
      gameType: 'Texas Hold\'em',
    },
  })

  const onSubmit = async (data: GameFormData) => {
    if (!user) {
      alert('You must be logged in to create a game')
      return
    }

    setIsSubmitting(true)
    try {
      const { createGame } = await import('@/lib/supabase/games')
      
      const game = await createGame({
        host_id: user.id,
        title: data.title,
        location: data.location,
        date: data.date,
        time: data.time,
        max_players: data.maxPlayers,
        buy_in: data.buyIn,
        small_blind: data.smallBlind || null,
        big_blind: data.bigBlind || null,
        game_type: data.gameType,
        description: data.description || null,
        university: user.university,
      })

      console.log('Game created:', game)
      onGameCreated?.(data)
      onClose()
    } catch (error: any) {
      console.error('Error creating game:', error)
      alert(error.message || 'Failed to create game. Please try again.')
    } finally {
      setIsSubmitting(false)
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
          className="relative z-10 w-full max-w-2xl poker-card border-2 border-poker-primary/30 p-8 max-h-[90vh] overflow-y-auto"
        >
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-3xl font-bold poker-text-gradient">Host a Game</h2>
            <button
              onClick={onClose}
              className="text-poker-text-muted hover:text-poker-text-primary transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <div>
              <label className="block text-poker-text-primary mb-2 font-semibold">
                Game Title
              </label>
              <input
                {...register('title')}
                type="text"
                placeholder="e.g., Friday Night Tournament"
                className="poker-input w-full"
              />
              {errors.title && (
                <p className="text-poker-red text-xs mt-1">{errors.title.message}</p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-poker-text-primary mb-2 font-semibold">
                  <Calendar className="w-4 h-4 inline mr-2" />
                  Date
                </label>
                <input
                  {...register('date')}
                  type="date"
                  className="poker-input w-full"
                />
                {errors.date && (
                  <p className="text-poker-red text-xs mt-1">{errors.date.message}</p>
                )}
              </div>

              <div>
                <label className="block text-poker-text-primary mb-2 font-semibold">
                  <Clock className="w-4 h-4 inline mr-2" />
                  Time
                </label>
                <input
                  {...register('time')}
                  type="time"
                  className="poker-input w-full"
                />
                {errors.time && (
                  <p className="text-poker-red text-xs mt-1">{errors.time.message}</p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-poker-text-primary mb-2 font-semibold">
                <MapPin className="w-4 h-4 inline mr-2" />
                Location
              </label>
              <input
                {...register('location')}
                type="text"
                placeholder="e.g., Student Union, Room 204"
                className="poker-input w-full"
              />
              {errors.location && (
                <p className="text-poker-red text-xs mt-1">{errors.location.message}</p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-poker-text-primary mb-2 font-semibold">
                  <Users className="w-4 h-4 inline mr-2" />
                  Max Players
                </label>
                <input
                  {...register('maxPlayers', { valueAsNumber: true })}
                  type="number"
                  min="2"
                  max="10"
                  className="poker-input w-full"
                />
                {errors.maxPlayers && (
                  <p className="text-poker-red text-xs mt-1">{errors.maxPlayers.message}</p>
                )}
              </div>

              <div>
                <label className="block text-poker-text-primary mb-2 font-semibold">
                  <DollarSign className="w-4 h-4 inline mr-2" />
                  Buy-in ($)
                </label>
                <input
                  {...register('buyIn', { valueAsNumber: true })}
                  type="number"
                  min="1"
                  step="0.01"
                  className="poker-input w-full"
                />
                {errors.buyIn && (
                  <p className="text-poker-red text-xs mt-1">{errors.buyIn.message}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-poker-text-primary mb-2 font-semibold">
                  <TrendingUp className="w-4 h-4 inline mr-2" />
                  Small Blind ($)
                </label>
                <input
                  {...register('smallBlind', { valueAsNumber: true })}
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="poker-input w-full"
                />
                {errors.smallBlind && (
                  <p className="text-poker-red text-xs mt-1">{errors.smallBlind.message}</p>
                )}
              </div>

              <div>
                <label className="block text-poker-text-primary mb-2 font-semibold">
                  <TrendingUp className="w-4 h-4 inline mr-2" />
                  Big Blind ($)
                </label>
                <input
                  {...register('bigBlind', { valueAsNumber: true })}
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="poker-input w-full"
                />
                {errors.bigBlind && (
                  <p className="text-poker-red text-xs mt-1">{errors.bigBlind.message}</p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-poker-text-primary mb-2 font-semibold">
                Game Type
              </label>
              <select {...register('gameType')} className="poker-input w-full">
                <option value="Texas Hold'em">Texas Hold&apos;em</option>
                <option value="No Limit Hold'em">No Limit Hold&apos;em</option>
                <option value="Pot Limit Omaha">Pot Limit Omaha</option>
                <option value="7 Card Stud">7 Card Stud</option>
                <option value="Mixed Games">Mixed Games</option>
              </select>
              {errors.gameType && (
                <p className="text-poker-red text-xs mt-1">{errors.gameType.message}</p>
              )}
            </div>

            <div>
              <label className="block text-poker-text-primary mb-2 font-semibold">
                Description (Optional)
              </label>
              <textarea
                {...register('description')}
                rows={3}
                placeholder="Add any additional details about your game..."
                className="poker-input w-full resize-none"
              />
            </div>

            <div className="flex gap-4 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="poker-button-secondary flex-1"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="poker-button flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Creating...' : 'Create Game'}
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}

