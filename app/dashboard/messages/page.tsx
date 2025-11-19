'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import DashboardLayout from '@/components/dashboard/DashboardLayout'
import { Card, CardContent } from '@/components/ui/card'
import { User, MessageCircle, Search } from 'lucide-react'
import MessageModal from '@/components/dashboard/MessageModal'
import { motion } from 'framer-motion'

interface Conversation {
  id: string
  playerId: string
  playerName: string
  lastMessage: string
  timestamp: Date
  unread: number
  status: 'online' | 'offline'
}

export default function MessagesPage() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [loadingConversations, setLoadingConversations] = useState(true)
  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    if (!loading && !user) {
      router.push('/')
    }
  }, [user, loading, router])

  // Load conversations from database
  useEffect(() => {
    const loadConversations = async () => {
      if (!user) return

      setLoadingConversations(true)
      try {
        const { getConversations } = await import('@/lib/supabase/messages')
        const dbConversations = await getConversations(user.id)
        
        // Convert to component format
        const convertedConversations: Conversation[] = dbConversations.map(conv => ({
          id: conv.userId,
          playerId: conv.userId,
          playerName: conv.userName,
          lastMessage: conv.lastMessage,
          timestamp: new Date(conv.lastMessageTime),
          unread: conv.unreadCount,
          status: 'offline' as const, // We don't track online status yet
        }))

        setConversations(convertedConversations)
      } catch (error) {
        console.error('Error loading conversations:', error)
      } finally {
        setLoadingConversations(false)
      }
    }

    if (user) {
      loadConversations()
    }
  }, [user])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-poker-darker">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-poker-primary"></div>
      </div>
    )
  }

  if (!user) return null

  const filteredConversations = conversations.filter((conv) =>
    conv.playerName.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const formatTime = (date: Date) => {
    const now = new Date()
    const diff = now.getTime() - date.getTime()
    const hours = Math.floor(diff / (1000 * 60 * 60))
    const days = Math.floor(hours / 24)

    if (hours < 1) return 'Just now'
    if (hours < 24) return `${hours}h ago`
    if (days < 7) return `${days}d ago`
    return date.toLocaleDateString()
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h1 className="text-4xl font-bold poker-text-gradient">Messages</h1>
          <button
            onClick={async () => {
              if (!user) return
              try {
                const { getAllUsers } = await import('@/lib/supabase/messages')
                const users = await getAllUsers(user.id)
                const userName = prompt('Enter the name of the player you want to message:')
                if (!userName) return
                const selectedUser = users.find((u: any) => u.name.toLowerCase().includes(userName.toLowerCase()))
                if (selectedUser) {
                  setSelectedConversation({
                    id: selectedUser.id,
                    playerId: selectedUser.id,
                    playerName: selectedUser.name,
                    lastMessage: '',
                    timestamp: new Date(),
                    unread: 0,
                    status: 'offline',
                  })
                } else {
                  alert('Player not found')
                }
              } catch (error) {
                console.error('Error loading users:', error)
              }
            }}
            className="poker-button"
          >
            New Message
          </button>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-poker-text-muted w-5 h-5" />
          <input
            type="text"
            placeholder="Search conversations..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="poker-input w-full pl-10"
          />
        </div>

        {/* Conversations List */}
        <Card className="poker-card">
          <CardContent className="p-0">
            <div className="divide-y divide-poker-primary/10">
              {loadingConversations ? (
                <div className="p-8 text-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-poker-primary mx-auto"></div>
                  <p className="text-poker-text-muted mt-4">Loading conversations...</p>
                </div>
              ) : filteredConversations.length === 0 ? (
                <div className="p-8 text-center text-poker-text-muted">
                  {searchQuery ? 'No conversations found' : 'No conversations yet. Start messaging players!'}
                </div>
              ) : (
                filteredConversations.map((conversation, index) => (
                  <motion.div
                    key={conversation.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.05 }}
                    onClick={() => setSelectedConversation(conversation)}
                    className="p-4 hover:bg-poker-primary/5 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-4">
                      <div className="relative">
                        <div className="w-12 h-12 rounded-full bg-primary-gradient/20 flex items-center justify-center">
                          <User className="w-6 h-6 text-poker-primary" />
                        </div>
                        {conversation.status === 'online' && (
                          <div className="absolute bottom-0 right-0 w-3 h-3 bg-poker-green rounded-full border-2 border-poker-dark-blue"></div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1">
                          <h3 className="font-semibold text-poker-text-primary truncate">
                            {conversation.playerName}
                          </h3>
                          <span className="text-xs text-poker-text-muted">
                            {formatTime(conversation.timestamp)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <p className="text-sm text-poker-text-secondary truncate">
                            {conversation.lastMessage}
                          </p>
                          {conversation.unread > 0 && (
                            <span className="ml-2 px-2 py-0.5 rounded-full bg-primary-gradient text-white text-xs font-semibold">
                              {conversation.unread}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Message Modal */}
      {selectedConversation && (
        <MessageModal
          playerName={selectedConversation.playerName}
          playerId={selectedConversation.playerId}
          onClose={() => {
            setSelectedConversation(null)
            // Reload conversations to update unread counts
            if (user) {
              const { getConversations } = require('@/lib/supabase/messages')
              getConversations(user.id).then((dbConversations: any[]) => {
                const convertedConversations: Conversation[] = dbConversations.map(conv => ({
                  id: conv.userId,
                  playerId: conv.userId,
                  playerName: conv.userName,
                  lastMessage: conv.lastMessage,
                  timestamp: new Date(conv.lastMessageTime),
                  unread: conv.unreadCount,
                  status: 'offline' as const,
                }))
                setConversations(convertedConversations)
              }).catch(console.error)
            }
          }}
        />
      )}
    </DashboardLayout>
  )
}

