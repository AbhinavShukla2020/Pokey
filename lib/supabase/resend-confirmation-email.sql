-- ============================================
-- RESEND CONFIRMATION EMAIL
-- ============================================
-- This function allows you to manually trigger a confirmation email
-- Note: You'll need to use the Supabase API or Dashboard to actually resend
-- This SQL just helps you identify which users need confirmation
-- ============================================

-- View all unconfirmed users
SELECT 
  id,
  email,
  email_confirmed_at,
  created_at,
  raw_user_meta_data->>'name' as name,
  raw_user_meta_data->>'university' as university
FROM auth.users
WHERE email_confirmed_at IS NULL
ORDER BY created_at DESC;

-- ============================================
-- TO RESEND EMAIL VIA SUPABASE DASHBOARD:
-- ============================================
-- 1. Go to Supabase Dashboard → Authentication → Users
-- 2. Find the user by email
-- 3. Click on the user
-- 4. Click "Resend confirmation email" button
-- ============================================

-- ============================================
-- TO RESEND EMAIL VIA API (from your app):
-- ============================================
-- Use: supabase.auth.resend({ type: 'signup', email: 'user@example.com' })
-- ============================================

