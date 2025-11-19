// Games functions - will use dynamic imports for Supabase

export interface Game {
  id: string
  host_id: string
  title: string
  location: string
  date: string
  time: string
  max_players: number
  buy_in: number
  small_blind: number | null
  big_blind: number | null
  game_type: string
  description: string | null
  university: string
  players_count: number
  created_at: string
  updated_at: string
  host?: {
    id: string
    name: string
    email: string
  }
}

export async function getGames(filters?: {
  university?: string
  hostId?: string
  userId?: string // For games user joined
}) {
  const { getSupabase } = await import('./client')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('Supabase not initialized')

  let query = supabase
    .from('games')
    .select(`
      *,
      host:users!games_host_id_fkey(id, name, email)
    `)
    .order('date', { ascending: true })
    .order('time', { ascending: true })

  if (filters?.university) {
    query = query.eq('university', filters.university)
  }

  if (filters?.hostId) {
    query = query.eq('host_id', filters.hostId)
  }

  const { data, error } = await query

  if (error) throw error

  // If filtering by userId (games they joined), filter in memory
  if (filters?.userId) {
    const { getSupabase } = await import('./client')
    const supabase = await getSupabase()
    if (!supabase) throw new Error('Supabase not initialized')
    
    const { data: participants } = await supabase
      .from('game_participants')
      .select('game_id')
      .eq('user_id', filters.userId)

    const joinedGameIds = new Set(participants?.map((p: any) => p.game_id) || [])
    return (data || []).filter((game: any) => joinedGameIds.has(game.id)) as Game[]
  }

  return (data || []) as Game[]
}

export async function getGameById(id: string): Promise<Game | null> {
  const { getSupabase } = await import('./client')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('Supabase not initialized')

  const { data, error } = await supabase
    .from('games')
    .select(`
      *,
      host:users!games_host_id_fkey(id, name, email)
    `)
    .eq('id', id)
    .single()

  if (error) {
    if (error.code === 'PGRST116') return null // Not found
    throw error
  }

  return data as Game
}

export async function createGame(gameData: {
  host_id: string
  title: string
  location: string
  date: string
  time: string
  max_players: number
  buy_in: number
  small_blind?: number | null
  big_blind?: number | null
  game_type: string
  description?: string | null
  university: string
}): Promise<Game> {
  const { getSupabase } = await import('./client')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('Supabase not initialized')

  const { data, error } = await supabase
    .from('games')
    .insert(gameData)
    .select(`
      *,
      host:users!games_host_id_fkey(id, name, email)
    `)
    .single()

  if (error) throw error
  return data as Game
}

export async function updateGame(id: string, updates: Partial<Game>): Promise<Game> {
  const { getSupabase } = await import('./client')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('Supabase not initialized')

  const { data, error } = await supabase
    .from('games')
    .update(updates)
    .eq('id', id)
    .select(`
      *,
      host:users!games_host_id_fkey(id, name, email)
    `)
    .single()

  if (error) throw error
  return data as Game
}

export async function deleteGame(id: string): Promise<void> {
  const { getSupabase } = await import('./client')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('Supabase not initialized')

  const { error } = await supabase
    .from('games')
    .delete()
    .eq('id', id)

  if (error) throw error
}

export async function joinGame(gameId: string, userId: string, paymentMethod: string = 'cash'): Promise<void> {
  const { getSupabase } = await import('./client')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('Supabase not initialized')

  const { error } = await supabase
    .from('game_participants')
    .insert({
      game_id: gameId,
      user_id: userId,
      payment_method: paymentMethod,
    })

  if (error) {
    // Check if already joined
    if (error.code === '23505') {
      throw new Error('You have already joined this game')
    }
    throw error
  }
}

export async function leaveGame(gameId: string, userId: string): Promise<void> {
  const { getSupabase } = await import('./client')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('Supabase not initialized')

  const { error } = await supabase
    .from('game_participants')
    .delete()
    .eq('game_id', gameId)
    .eq('user_id', userId)

  if (error) throw error
}

export async function checkUserJoinedGame(gameId: string, userId: string): Promise<boolean> {
  const { getSupabase } = await import('./client')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('Supabase not initialized')

  const { data, error } = await supabase
    .from('game_participants')
    .select('id')
    .eq('game_id', gameId)
    .eq('user_id', userId)
    .single()

  if (error && error.code !== 'PGRST116') throw error
  return !!data
}

export async function getGameParticipants(gameId: string) {
  const { getSupabase } = await import('./client')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('Supabase not initialized')

  const { data, error } = await supabase
    .from('game_participants')
    .select(`
      *,
      user:users!game_participants_user_id_fkey(id, name, email)
    `)
    .eq('game_id', gameId)
    .order('joined_at', { ascending: true })

  if (error) throw error
  return data || []
}

