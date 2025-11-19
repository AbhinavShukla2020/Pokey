-- ============================================
-- CLEAR ALL DATA FROM DATABASE
-- ============================================
-- WARNING: This will delete ALL data from your database!
-- Run this in your Supabase SQL Editor
-- ============================================

-- Delete in order to respect foreign key constraints

-- 1. Delete all messages
DELETE FROM public.messages;

-- 2. Delete all game participants
DELETE FROM public.game_participants;

-- 3. Delete all games
DELETE FROM public.games;

-- 4. Delete all user profiles
DELETE FROM public.users;

-- 5. (Optional) Delete all auth users
-- WARNING: This will delete all authentication users too
-- Uncomment the line below if you want to delete auth users as well
-- DELETE FROM auth.users;

-- Verify tables are empty
SELECT 
  (SELECT COUNT(*) FROM public.messages) as messages_count,
  (SELECT COUNT(*) FROM public.game_participants) as participants_count,
  (SELECT COUNT(*) FROM public.games) as games_count,
  (SELECT COUNT(*) FROM public.users) as users_count;

