# Database Setup Instructions

This project uses **Supabase** (PostgreSQL) as the database. Follow these steps to set it up:

## Step 1: Set Up Environment Variables

1. In your project root, create a file named `.env.local` (if it doesn't exist)
2. Add the following environment variables:

```env
NEXT_PUBLIC_SUPABASE_URL=https://yerojwzpfpbvmxbfngqu.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inllcm9qd3pwZnBidm14YmZuZ3F1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM0MzcyMjksImV4cCI6MjA3OTAxMzIyOX0.7f2NPl1p4ISt57lmC-yfhAS3HYsEqoNsIueSZEFUAug
```

## Step 2: Create Database Tables

1. Go to your Supabase project dashboard: https://yerojwzpfpbvmxbfngqu.supabase.co
2. Navigate to **SQL Editor** (in the left sidebar)
3. Click **"New query"**
4. Open the file `lib/supabase/database.sql` from this project
5. Copy the **entire contents** of the file
6. Paste it into the SQL editor
7. Click **"Run"** (or press Cmd/Ctrl + Enter)
8. You should see "Success. No rows returned" or similar success message

## Step 3: Verify Tables Were Created

1. In Supabase dashboard, go to **Table Editor** (in the left sidebar)
2. You should see these tables:
   - `users` - User profiles
   - `games` - Poker games
   - `game_participants` - Game participants (junction table)
   - `messages` - Direct messages between users

3. Verify that Row Level Security (RLS) is enabled:
   - Click on each table
   - Check the "RLS policies" indicator - each table should show policies

## Step 4: Verify RLS Policies

1. In the Table Editor, click on the `users` table
2. You should see "3 RLS policies" in the action bar
3. To view policies:
   - Go to **Authentication** → **Policies** in the Supabase dashboard
   - Or check each table's policies in the Table Editor

## Step 5: Test the Connection

1. Restart your Next.js dev server (if it's running):
   ```bash
   npm run dev
   ```

2. Open your app at [http://localhost:3000](http://localhost:3000)

3. Try signing up a new account - it should work!

## Database Schema Overview

### Tables

- **users**: User profiles linked to Supabase auth
- **games**: Poker game listings with host, location, date, buy-in, etc.
- **game_participants**: Many-to-many relationship between users and games
- **messages**: Direct messages between users

### Key Features

- **Automatic timestamps**: `created_at` and `updated_at` are automatically managed
- **Player count tracking**: `players_count` in games table is automatically updated via triggers
- **Row Level Security**: All tables have RLS enabled with appropriate policies
- **Foreign key constraints**: Ensures data integrity with cascade deletes

## Troubleshooting

### "Missing Supabase environment variables" error
- Make sure `.env.local` exists in the project root
- Make sure the variable names start with `NEXT_PUBLIC_`
- Restart your dev server after creating/updating `.env.local`

### Database connection issues
- Verify your Supabase project is active (not paused)
- Check that the URL and API key are correct in `.env.local`
- Make sure you've run the SQL schema script

### RLS policy errors
- Verify all policies were created by checking the Table Editor
- If policies are missing, re-run the relevant policy creation statements from `database.sql`

### "relation does not exist" errors
- Make sure you've run the entire `database.sql` script
- Check that all tables appear in the Table Editor
- Verify you're using the correct schema (should be `public`)

### Foreign key constraint errors
- Make sure the `users` table exists before creating games
- Ensure you're using valid UUIDs for foreign keys
- Check that referenced records exist before inserting

## Next Steps

After setting up the database:
1. Test user registration and login
2. Create a test game
3. Test joining/leaving games
4. Test messaging functionality

## Important Notes

- The `users` table references `auth.users` from Supabase Auth
- When a user signs up, they must create a profile in the `users` table
- All timestamps are in UTC
- The `players_count` field is automatically maintained by database triggers
