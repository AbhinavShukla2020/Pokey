-- ============================================
-- CLEAR EVERYTHING - Complete Database Reset
-- ============================================
-- This script clears ALL data including auth users
-- Use this when you want a completely fresh start
-- ============================================
-- Run this in your Supabase SQL Editor
-- ============================================

-- Show what we're about to delete
SELECT 
  (SELECT COUNT(*) FROM auth.users) as auth_users_count,
  (SELECT COUNT(*) FROM public.users) as profile_users_count,
  (SELECT COUNT(*) FROM public.games) as games_count,
  (SELECT COUNT(*) FROM public.game_participants) as participants_count,
  (SELECT COUNT(*) FROM public.messages) as messages_count;

-- ============================================
-- DELETE ALL DATA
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

-- 5. Delete all auth users (THIS IS THE KEY ONE!)
-- This will allow you to sign up again with the same emails
DELETE FROM auth.users;

-- ============================================
-- VERIFY EVERYTHING IS CLEARED
-- ============================================

SELECT 
  (SELECT COUNT(*) FROM auth.users) as auth_users_remaining,
  (SELECT COUNT(*) FROM public.users) as profile_users_remaining,
  (SELECT COUNT(*) FROM public.games) as games_remaining,
  (SELECT COUNT(*) FROM public.game_participants) as participants_remaining,
  (SELECT COUNT(*) FROM public.messages) as messages_remaining;

-- All counts should be 0

