-- ============================================
-- RESTORE/ENSURE USER PROFILES EXIST
-- ============================================
-- This script ensures all users in auth.users have profiles in public.users
-- Run this in your Supabase SQL Editor
-- ============================================

-- First, check current status - see which users are missing profiles
SELECT 
  au.id,
  au.email,
  au.email_confirmed_at,
  CASE 
    WHEN pu.id IS NOT NULL THEN 'Profile exists ✓'
    ELSE 'Profile missing ✗ - Will be created'
  END as profile_status,
  pu.name,
  pu.university
FROM auth.users au
LEFT JOIN public.users pu ON au.id = pu.id
ORDER BY au.email;

-- ============================================
-- CREATE PROFILES FOR ALL AUTH USERS
-- ============================================
-- This will create profiles for any users that exist in auth.users but not in public.users
-- ============================================

INSERT INTO public.users (id, email, name, university)
SELECT 
  au.id,
  au.email,
  COALESCE(
    NULLIF(au.raw_user_meta_data->>'name', ''),
    SPLIT_PART(au.email, '@', 1),  -- Use email prefix as name if no name in metadata
    'User'
  ) as name,
  COALESCE(
    NULLIF(au.raw_user_meta_data->>'university', ''),
    ''  -- Default to empty string if no university
  ) as university
FROM auth.users au
LEFT JOIN public.users pu ON au.id = pu.id
WHERE pu.id IS NULL  -- Only insert if profile doesn't exist
ON CONFLICT (id) DO UPDATE
SET 
  email = EXCLUDED.email,
  name = COALESCE(
    NULLIF(EXCLUDED.name, ''),
    NULLIF(EXCLUDED.name, 'User'),
    public.users.name
  ),
  university = COALESCE(
    NULLIF(EXCLUDED.university, ''),
    public.users.university
  );

-- ============================================
-- UPDATE EXISTING PROFILES WITH CORRECT DATA
-- ============================================
-- This ensures existing profiles have the latest data from auth.users
-- ============================================

UPDATE public.users pu
SET 
  email = au.email,
  name = COALESCE(
    NULLIF(au.raw_user_meta_data->>'name', ''),
    NULLIF(pu.name, ''),
    SPLIT_PART(au.email, '@', 1),
    'User'
  ),
  university = COALESCE(
    NULLIF(au.raw_user_meta_data->>'university', ''),
    NULLIF(pu.university, ''),
    ''
  )
FROM auth.users au
WHERE pu.id = au.id;

-- ============================================
-- VERIFY ALL USERS NOW HAVE PROFILES
-- ============================================

SELECT 
  au.id,
  au.email,
  au.email_confirmed_at,
  CASE 
    WHEN pu.id IS NOT NULL THEN 'Profile exists ✓'
    ELSE 'Profile missing ✗'
  END as profile_status,
  pu.name,
  pu.university,
  pu.created_at as profile_created_at
FROM auth.users au
LEFT JOIN public.users pu ON au.id = pu.id
ORDER BY au.email;

-- All users should now show "Profile exists ✓"

