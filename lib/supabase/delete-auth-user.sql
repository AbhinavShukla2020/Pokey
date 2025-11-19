-- ============================================
-- DELETE AUTH USER BY EMAIL
-- ============================================
-- This deletes a user from auth.users, which will cascade delete
-- their profile from public.users (due to ON DELETE CASCADE)
-- ============================================
-- Replace 'your-email@example.com' with the email you want to delete
-- ============================================

-- Delete user from auth.users (this will cascade delete from public.users)
DELETE FROM auth.users
WHERE email = 'your-email@example.com';

-- Verify the user was deleted
SELECT 
  (SELECT COUNT(*) FROM auth.users WHERE email = 'your-email@example.com') as auth_user_count,
  (SELECT COUNT(*) FROM public.users WHERE email = 'your-email@example.com') as profile_count;

-- ============================================
-- ALTERNATIVE: Delete all unconfirmed users
-- ============================================
-- Uncomment the lines below to delete ALL unconfirmed users
-- WARNING: This will delete all users who haven't confirmed their email
-- ============================================

-- DELETE FROM auth.users
-- WHERE email_confirmed_at IS NULL;

-- ============================================
-- ALTERNATIVE: View all users to find the one you want to delete
-- ============================================
-- Uncomment to see all users and their confirmation status
-- ============================================

-- SELECT 
--   id,
--   email,
--   email_confirmed_at,
--   created_at,
--   raw_user_meta_data
-- FROM auth.users
-- ORDER BY created_at DESC;

