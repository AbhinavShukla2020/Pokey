// Messages functions - will use dynamic imports for Supabase

export interface Message {
  id: string
  sender_id: string
  receiver_id: string
  message: string
  created_at: string
  sender?: {
    id: string
    name: string
    email: string
  }
  receiver?: {
    id: string
    name: string
    email: string
  }
}

export interface Conversation {
  userId: string
  userName: string
  lastMessage: string
  lastMessageTime: string
  unreadCount: number
}

// Send a message
export async function sendMessage(
  senderId: string,
  receiverId: string,
  message: string
): Promise<Message> {
  const { getSupabase } = await import('./client')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('Supabase not initialized')

  const { data, error } = await supabase
    .from('messages')
    .insert({
      sender_id: senderId,
      receiver_id: receiverId,
      message: message,
    })
    .select(`
      *,
      sender:users!messages_sender_id_fkey(id, name, email),
      receiver:users!messages_receiver_id_fkey(id, name, email)
    `)
    .single()

  if (error) throw error
  return data as Message
}

// Get messages between two users
export async function getMessages(
  userId1: string,
  userId2: string
): Promise<Message[]> {
  const { getSupabase } = await import('./client')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('Supabase not initialized')

  const { data, error } = await supabase
    .from('messages')
    .select(`
      *,
      sender:users!messages_sender_id_fkey(id, name, email),
      receiver:users!messages_receiver_id_fkey(id, name, email)
    `)
    .or(`and(sender_id.eq.${userId1},receiver_id.eq.${userId2}),and(sender_id.eq.${userId2},receiver_id.eq.${userId1})`)
    .order('created_at', { ascending: true })

  if (error) throw error
  return (data || []) as Message[]
}

// Get all conversations for a user
export async function getConversations(userId: string): Promise<Conversation[]> {
  const { getSupabase } = await import('./client')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('Supabase not initialized')

  // Get all messages where user is sender or receiver
  const { data: messages, error } = await supabase
    .from('messages')
    .select(`
      *,
      sender:users!messages_sender_id_fkey(id, name, email),
      receiver:users!messages_receiver_id_fkey(id, name, email)
    `)
    .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
    .order('created_at', { ascending: false })

  if (error) throw error

  // Group messages by conversation partner
  const conversationsMap = new Map<string, Conversation>()

  for (const message of messages || []) {
    const otherUserId = message.sender_id === userId ? message.receiver_id : message.sender_id
    const otherUser = message.sender_id === userId ? message.receiver : message.sender

    if (!conversationsMap.has(otherUserId)) {
      conversationsMap.set(otherUserId, {
        userId: otherUserId,
        userName: otherUser?.name || 'Unknown',
        lastMessage: message.message,
        lastMessageTime: message.created_at,
        unreadCount: 0, // TODO: Implement proper unread tracking
      })
    } else {
      const conv = conversationsMap.get(otherUserId)!
      // Update if this is a more recent message
      if (new Date(message.created_at) > new Date(conv.lastMessageTime)) {
        conv.lastMessage = message.message
        conv.lastMessageTime = message.created_at
        // If the most recent message is to the current user, mark as potentially unread
        // For now, we'll just set to 0 since we don't have read receipts
        conv.unreadCount = 0
      }
    }
  }

  return Array.from(conversationsMap.values()).sort(
    (a, b) => new Date(b.lastMessageTime).getTime() - new Date(a.lastMessageTime).getTime()
  )
}

// Get all users (for starting new conversations)
export async function getAllUsers(excludeUserId?: string) {
  const { getSupabase } = await import('./client')
  const supabase = await getSupabase()
  if (!supabase) throw new Error('Supabase not initialized')

  let query = supabase
    .from('users')
    .select('id, name, email, university')
    .order('name', { ascending: true })

  if (excludeUserId) {
    query = query.neq('id', excludeUserId)
  }

  const { data, error } = await query

  if (error) throw error
  return data || []
}

