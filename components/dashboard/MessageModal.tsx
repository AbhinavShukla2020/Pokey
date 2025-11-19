'use client'

import { motion, AnimatePresence } from 'framer-motion'
import { X, Send, User } from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import { useAuth } from '@/contexts/AuthContext'

interface Message {
  id: string
  text: string
  sender: 'me' | 'them'
  timestamp: Date
}

interface MessageModalProps {
  playerName: string
  playerId: string
  onClose: () => void
}

export default function MessageModal({ playerName, playerId, onClose }: MessageModalProps) {
  const { user } = useAuth()
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [newMessage, setNewMessage] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // Load messages from database
  useEffect(() => {
    const loadMessages = async () => {
      if (!user || !playerId) return

      setLoading(true)
      try {
        const { getMessages } = await import('@/lib/supabase/messages')
        const dbMessages = await getMessages(user.id, playerId)
        
        // Convert to component format
        const convertedMessages: Message[] = dbMessages.map(msg => ({
          id: msg.id,
          text: msg.message,
          sender: msg.sender_id === user.id ? 'me' : 'them',
          timestamp: new Date(msg.created_at),
        }))

        setMessages(convertedMessages)
      } catch (error) {
        console.error('Error loading messages:', error)
      } finally {
        setLoading(false)
      }
    }

    loadMessages()
  }, [user, playerId])

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = async () => {
    if (!newMessage.trim() || !user || sending) return

    setSending(true)
    try {
      const { sendMessage } = await import('@/lib/supabase/messages')
      const sentMessage = await sendMessage(user.id, playerId, newMessage.trim())

      // Add message to local state
      const message: Message = {
        id: sentMessage.id,
        text: sentMessage.message,
        sender: 'me',
        timestamp: new Date(sentMessage.created_at),
      }

      setMessages([...messages, message])
      setNewMessage('')
    } catch (error: any) {
      console.error('Error sending message:', error)
      alert(error.message || 'Failed to send message. Please try again.')
    } finally {
      setSending(false)
    }
  }

  const formatTime = (date: Date) => {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(date)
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
          className="relative z-10 w-full max-w-2xl poker-card border-2 border-poker-primary/30 flex flex-col h-[600px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-poker-primary/20">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-primary-gradient/20 flex items-center justify-center">
                <User className="w-5 h-5 text-poker-primary" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-poker-text-primary">{playerName}</h2>
                <div className="text-xs text-poker-text-muted">Online</div>
              </div>
            </div>
            <button
              onClick={onClose}
              className="text-poker-text-muted hover:text-poker-text-primary transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {loading ? (
              <div className="flex items-center justify-center h-full">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-poker-primary"></div>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex items-center justify-center h-full text-poker-text-muted">
                <p>No messages yet. Start the conversation!</p>
              </div>
            ) : (
              messages.map((message) => (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex ${message.sender === 'me' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[70%] rounded-lg p-4 ${
                    message.sender === 'me'
                      ? 'bg-primary-gradient text-white'
                      : 'bg-poker-dark-blue/50 text-poker-text-primary border border-poker-primary/20'
                  }`}
                >
                  <p className="text-sm leading-relaxed">{message.text}</p>
                  <div
                    className={`text-xs mt-2 ${
                      message.sender === 'me' ? 'text-white/70' : 'text-poker-text-muted'
                    }`}
                  >
                    {formatTime(message.timestamp)}
                  </div>
                </div>
              </motion.div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="p-6 border-t border-poker-primary/20">
            <div className="flex gap-3">
              <input
                type="text"
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && handleSend()}
                placeholder="Type a message..."
                className="poker-input flex-1"
              />
              <button
                onClick={handleSend}
                disabled={!newMessage.trim() || sending}
                className="poker-button px-6 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {sending ? (
                  <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-white/30"></div>
                ) : (
                  <Send className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}

