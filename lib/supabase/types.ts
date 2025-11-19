export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string
          email: string
          name: string
          university: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          email: string
          name: string
          university: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email?: string
          name?: string
          university?: string
          updated_at?: string
        }
      }
      games: {
        Row: {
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
        }
        Insert: {
          id?: string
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
          players_count?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          host_id?: string
          title?: string
          location?: string
          date?: string
          time?: string
          max_players?: number
          buy_in?: number
          small_blind?: number | null
          big_blind?: number | null
          game_type?: string
          description?: string | null
          university?: string
          players_count?: number
          updated_at?: string
        }
      }
      game_participants: {
        Row: {
          id: string
          game_id: string
          user_id: string
          payment_method: string
          joined_at: string
        }
        Insert: {
          id?: string
          game_id: string
          user_id: string
          payment_method?: string
          joined_at?: string
        }
        Update: {
          id?: string
          game_id?: string
          user_id?: string
          payment_method?: string
        }
      }
      messages: {
        Row: {
          id: string
          sender_id: string
          receiver_id: string
          message: string
          created_at: string
        }
        Insert: {
          id?: string
          sender_id: string
          receiver_id: string
          message: string
          created_at?: string
        }
        Update: {
          id?: string
          sender_id?: string
          receiver_id?: string
          message?: string
        }
      }
    }
  }
}

