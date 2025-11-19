-- ============================================
-- CHECK USER STATUS
-- ============================================
-- Run this to see the status of a specific user or all users
-- ============================================

-- Check a specific user by email (replace with your email)
SELECT 
  id,
  email,
  email_confirmed_at,
  created_at,
  last_sign_in_at,
  raw_user_meta_data->>'name' as name,
  raw_user_meta_data->>'university' as university,
  CASE 
    WHEN email_confirmed_at IS NULL THEN 'UNCONFIRMED - Needs email confirmation'
    ELSE 'CONFIRMED'
  END as status
FROM auth.users
WHERE email = 'your-email@example.com';

-- ============================================
-- Check ALL users and their status
-- ============================================
SELECT 
  id,
  email,
  email_confirmed_at,
  created_at,
  last_sign_in_at,
  raw_user_meta_data->>'name' as name,
  raw_user_meta_data->>'university' as university,
  CASE 
    WHEN email_confirmed_at IS NULL THEN 'UNCONFIRMED'
    ELSE 'CONFIRMED'
  END as status
FROM auth.users
ORDER BY created_at DESC;

-- ============================================
-- Check if user profile exists in public.users
-- ============================================
SELECT 
  u.id,
  u.email,
  u.name,
  u.university,
  au.email_confirmed_at,
  CASE 
    WHEN au.email_confirmed_at IS NULL THEN 'Auth user exists but email not confirmed'
    WHEN u.id IS NULL THEN 'Auth user confirmed but profile missing'
    ELSE 'OK - User and profile exist'
  END as status
FROM auth.users au
LEFT JOIN public.users u ON au.id = u.id
WHERE au.email = 'your-email@example.com';

