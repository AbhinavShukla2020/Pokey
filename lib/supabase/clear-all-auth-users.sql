-- ============================================
-- CLEAR ALL AUTH USERS
-- ============================================
-- WARNING: This will delete ALL users from auth.users!
-- This will also cascade delete all profiles from public.users
-- Use this when you want to completely reset authentication
-- ============================================
-- Run this in your Supabase SQL Editor
-- ============================================

-- First, let's see what we're about to delete
SELECT 
  COUNT(*) as total_users,
  COUNT(CASE WHEN email_confirmed_at IS NULL THEN 1 END) as unconfirmed_users,
  COUNT(CASE WHEN email_confirmed_at IS NOT NULL THEN 1 END) as confirmed_users
FROM auth.users;

-- ============================================
-- DELETE ALL AUTH USERS
-- ============================================
-- This will delete all users from auth.users
-- Due to CASCADE, it will also delete all related data:
-- - public.users (user profiles)
-- - public.games (games hosted by users)
-- - public.game_participants (game participants)
-- - public.messages (messages sent/received by users)
-- ============================================

DELETE FROM auth.users;

-- Verify all users are deleted
SELECT 
  COUNT(*) as remaining_users
FROM auth.users;

-- Verify related tables are also cleared (due to CASCADE)
SELECT 
  (SELECT COUNT(*) FROM public.users) as users_count,
  (SELECT COUNT(*) FROM public.games) as games_count,
  (SELECT COUNT(*) FROM public.game_participants) as participants_count,
  (SELECT COUNT(*) FROM public.messages) as messages_count;

-- ============================================
-- ALTERNATIVE: Delete only unconfirmed users
-- ============================================
-- If you only want to delete users who haven't confirmed their email,
-- uncomment the line below instead:
-- ============================================

-- DELETE FROM auth.users WHERE email_confirmed_at IS NULL;

-- ============================================
-- ALTERNATIVE: Delete specific users by email
-- ============================================
-- To delete specific users, use:
-- ============================================

-- DELETE FROM auth.users WHERE email IN ('email1@example.com', 'email2@example.com');

