'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Clock, Users, MapPin, Calendar, Play, TrendingUp, Search, Filter, DollarSign } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { Card, CardContent } from '@/components/ui/card'
import JoinGameModal from './JoinGameModal'
import GameDetailsModal from './GameDetailsModal'
import ManageGameModal from './ManageGameModal'
import { useAuth } from '@/contexts/AuthContext'
import type { Game as GameType } from '@/lib/supabase/games'

// Convert database Game type to component Game type
function convertGame(game: GameType): Game {
  const gameDate = new Date(`${game.date}T${game.time}`)
  return {
    id: game.id,
    title: game.title,
    host: game.host?.name || 'Unknown',
    location: game.location,
    date: gameDate,
    players: game.players_count,
    maxPlayers: game.max_players,
    buyIn: Number(game.buy_in),
    smallBlind: game.small_blind ? Number(game.small_blind) : undefined,
    bigBlind: game.big_blind ? Number(game.big_blind) : undefined,
    gameType: game.game_type,
    university: game.university,
    description: game.description || undefined,
  }
}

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

interface GamesListProps {
  showMyGames?: boolean
  showHosting?: boolean
  hostedGames?: Game[]
  onDeleteHostedGame?: (gameId: string) => void
}

export default function GamesList({ showMyGames = false, showHosting = false, hostedGames = [], onDeleteHostedGame }: GamesListProps) {
  const { user } = useAuth()
  const [games, setGames] = useState<Game[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedFilter, setSelectedFilter] = useState('all')
  const [selectedGame, setSelectedGame] = useState<Game | null>(null)
  const [gameForDetails, setGameForDetails] = useState<Game | null>(null)
  const [gameToManage, setGameToManage] = useState<Game | null>(null)
  const [myGameIds, setMyGameIds] = useState<string[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState<'date' | 'buyIn' | 'players'>('date')

  // Fetch games from database
  useEffect(() => {
    const loadGames = async () => {
      if (!user) return

      setLoading(true)
      try {
        const { getGames, checkUserJoinedGame } = await import('@/lib/supabase/games')
        
        let fetchedGames: GameType[] = []
        
        if (showHosting) {
          // Fetch games user is hosting
          fetchedGames = await getGames({ hostId: user.id })
        } else if (showMyGames) {
          // Fetch games user joined
          fetchedGames = await getGames({ userId: user.id })
        } else {
          // Fetch all games, optionally filtered by university
          const filters: any = {}
          if (selectedFilter === 'yours') {
            filters.university = user.university
          }
          fetchedGames = await getGames(filters)
        }

        const convertedGames = fetchedGames.map(convertGame)
        setGames(convertedGames)

        // Check which games user has joined
        if (!showHosting) {
          const joinedIds: string[] = []
          for (const game of convertedGames) {
            const isJoined = await checkUserJoinedGame(game.id, user.id)
            if (isJoined) {
              joinedIds.push(game.id)
            }
          }
          setMyGameIds(joinedIds)
        }
      } catch (error) {
        console.error('Error loading games:', error)
      } finally {
        setLoading(false)
      }
    }

    loadGames()
  }, [user, showMyGames, showHosting, selectedFilter])

  // Combine database games with hosted games (for newly created games)
  // Deduplicate by game ID to prevent showing the same game twice
  const gameIds = new Set(games.map(g => g.id))
  const uniqueHostedGames = hostedGames.filter(hg => !gameIds.has(hg.id))
  const allGames = [...games, ...uniqueHostedGames]

  const displayedGames = showHosting
    ? allGames.filter(game => game.host === user?.name || hostedGames.some(hg => hg.id === game.id))
    : showMyGames 
      ? allGames.filter(game => myGameIds.includes(game.id))
      : allGames

  const handleJoinGame = (game: Game) => {
    setSelectedGame(game)
  }

  const handleViewDetails = (game: Game) => {
    if (showHosting) {
      setGameToManage(game)
    } else {
      setGameForDetails(game)
    }
  }

  const handleCloseJoinModal = () => {
    setSelectedGame(null)
  }

  const handleGameJoined = async (gameId: string) => {
    // Add game to user's joined games
    if (!myGameIds.includes(gameId)) {
      setMyGameIds([...myGameIds, gameId])
    }
    // Update player count
    setGames(games.map(game => 
      game.id === gameId 
        ? { ...game, players: Math.min(game.players + 1, game.maxPlayers) }
        : game
    ))
    
    // Reload games to get updated data
    if (user) {
      try {
        const { getGames } = await import('@/lib/supabase/games')
        const filters: any = {}
        if (showMyGames) {
          filters.userId = user.id
        } else if (selectedFilter === 'yours') {
          filters.university = user.university
        }
        const fetchedGames = await getGames(filters)
        const convertedGames = fetchedGames.map(convertGame)
        setGames(convertedGames)
      } catch (error) {
        console.error('Error reloading games:', error)
      }
    }
  }

  const handleCloseDetailsModal = () => {
    setGameForDetails(null)
  }

  const handleJoinFromDetails = () => {
    if (gameForDetails) {
      const gameToJoin = gameForDetails
      setGameForDetails(null)
      setSelectedGame(gameToJoin)
    }
  }

  const filteredGames = displayedGames.filter(game => {
    if (searchQuery) {
      const query = searchQuery.toLowerCase()
      return (
        game.title.toLowerCase().includes(query) ||
        game.location.toLowerCase().includes(query) ||
        game.host.toLowerCase().includes(query) ||
        game.gameType.toLowerCase().includes(query)
      )
    }
    return true
  })

  const sortedGames = [...filteredGames].sort((a, b) => {
    switch (sortBy) {
      case 'date':
        return a.date.getTime() - b.date.getTime()
      case 'buyIn':
        return b.buyIn - a.buyIn
      case 'players':
        return b.players - a.players
      default:
        return 0
    }
  })

  return (
    <div>
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
        <h2 className="text-2xl font-bold poker-text-gradient">
          {showHosting ? 'Games You\'re Hosting' : showMyGames ? 'My Games' : 'Available Games'}
        </h2>
        {!showMyGames && !showHosting && (
          <div className="flex gap-3 w-full md:w-auto">
            <div className="flex-1 md:flex-initial relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-poker-text-muted" />
              <input
                type="text"
                placeholder="Search games..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 pr-4 py-2 poker-input text-sm w-full md:w-64"
              />
            </div>
            <select 
              className="poker-input text-sm"
              value={selectedFilter}
              onChange={(e) => setSelectedFilter(e.target.value)}
            >
              <option value="all">All Universities</option>
              <option value="yours">Your University</option>
            </select>
            <select 
              className="poker-input text-sm"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'date' | 'buyIn' | 'players')}
            >
              <option value="date">Sort by Date</option>
              <option value="buyIn">Sort by Buy-in</option>
              <option value="players">Sort by Players</option>
            </select>
          </div>
        )}
      </div>

      <div className="space-y-4">
        {loading ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-poker-primary mx-auto"></div>
            <p className="text-poker-text-muted mt-4">Loading games...</p>
          </div>
        ) : displayedGames.length === 0 ? (
          <div className="text-center py-12 text-poker-text-muted">
            {showHosting 
              ? 'You\'re not hosting any games yet. Click "Host Game" to create one!' 
              : showMyGames 
                ? 'You haven\'t joined any games yet.' 
                : 'No games available.'}
          </div>
        ) : (
          sortedGames.map((game, index) => {
            const isJoined = myGameIds.includes(game.id)
            return (
          <motion.div
            key={game.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.1 }}
          >
            <Card className="poker-card hover:border-poker-primary/50 transition-all cursor-pointer group poker-card-hover">
              <CardContent className="p-6">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h3 className="text-xl font-semibold text-poker-text-primary mb-1 group-hover:text-poker-primary-light transition-colors">
                      {game.title}
                    </h3>
                    <p className="text-poker-text-muted text-sm">Hosted by {game.host}</p>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-bold poker-text-gradient">${game.buyIn}</div>
                    <div className="text-poker-text-muted text-xs">Buy-in</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                  <div className="flex items-center gap-2 text-poker-text-secondary">
                    <Calendar className="w-4 h-4" />
                    <span className="text-sm">{format(game.date, 'MMM d, h:mm a')}</span>
                  </div>
                  <div className="flex items-center gap-2 text-poker-text-secondary">
                    <MapPin className="w-4 h-4" />
                    <span className="text-sm truncate">{game.location}</span>
                  </div>
                  <div className="flex items-center gap-2 text-poker-text-secondary">
                    <Users className="w-4 h-4" />
                    <span className="text-sm">{game.players}/{game.maxPlayers} players</span>
                  </div>
                  <div className="flex items-center gap-2 text-poker-text-secondary">
                    <Clock className="w-4 h-4" />
                    <span className="text-sm">{game.gameType}</span>
                  </div>
                </div>

                {(game.smallBlind || game.bigBlind) && (
                  <div className="flex items-center gap-2 text-poker-text-secondary mb-4">
                    <TrendingUp className="w-4 h-4" />
                    <span className="text-sm">
                      Blinds: ${game.smallBlind?.toFixed(2) || 'N/A'} / ${game.bigBlind?.toFixed(2) || 'N/A'}
                    </span>
                  </div>
                )}

                <div className="flex gap-3">
                  {showHosting ? (
                    <>
                      <div className="flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-primary-gradient/20 border border-poker-primary/30 text-poker-primary">
                        <span className="text-sm font-semibold">You&apos;re Hosting</span>
                      </div>
                      <button 
                        onClick={() => handleViewDetails(game)}
                        className="poker-button-secondary px-4 py-2"
                      >
                        Manage
                      </button>
                    </>
                  ) : (
                    <>
                      {!showMyGames && !isJoined && (
                        <button 
                          onClick={() => handleJoinGame(game)}
                          className="poker-button flex-1 flex items-center justify-center gap-2"
                        >
                          <Play className="w-4 h-4" />
                          Join Game
                        </button>
                      )}
                      {isJoined && (
                        <div className="flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-poker-green/10 border border-poker-green/30 text-poker-green">
                          <span className="text-sm font-semibold">Joined</span>
                        </div>
                      )}
                      <button 
                        onClick={() => handleViewDetails(game)}
                        className="poker-button-secondary px-4 py-2"
                      >
                        Details
                      </button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          </motion.div>
            )
          })
        )}
      </div>

      {/* Join Game Modal */}
      {selectedGame && (
        <JoinGameModal 
          game={selectedGame} 
          onClose={handleCloseJoinModal}
          onJoinSuccess={() => handleGameJoined(selectedGame.id)}
        />
      )}

      {/* Game Details Modal */}
      {gameForDetails && (
        <GameDetailsModal 
          game={gameForDetails} 
          onClose={handleCloseDetailsModal}
          onJoin={() => handleJoinFromDetails()}
        />
      )}

      {/* Manage Game Modal */}
      {gameToManage && (
        <ManageGameModal
          game={gameToManage}
          onClose={() => setGameToManage(null)}
          onDelete={(gameId) => {
            onDeleteHostedGame?.(gameId)
            setGameToManage(null)
          }}
        />
      )}
    </div>
  )
}

