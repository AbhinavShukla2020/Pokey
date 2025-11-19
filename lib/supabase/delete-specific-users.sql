-- ============================================
-- DELETE SPECIFIC USERS BY EMAIL
-- ============================================
-- This deletes the specific users that are showing in your Supabase dashboard
-- Run this in Supabase SQL Editor
-- ============================================

-- Delete users by their email addresses
DELETE FROM auth.users
WHERE email IN (
  'abhinav_shukla@berkeley.edu',
  'abhinavshukla408@gmail.com',
  'diyanns@gmail.com',
  'diyanshah@berkeley.edu',
  'phoenixh4cks@gmail.com',
  'testemail@gmail.com',
  'usacoabhinav@gmail.com'
);

-- Verify they're deleted
SELECT 
  COUNT(*) as remaining_users,
  email
FROM auth.users
WHERE email IN (
  'abhinav_shukla@berkeley.edu',
  'abhinavshukla408@gmail.com',
  'diyanns@gmail.com',
  'diyanshah@berkeley.edu',
  'phoenixh4cks@gmail.com',
  'testemail@gmail.com',
  'usacoabhinav@gmail.com'
)
GROUP BY email;

-- Should return 0 rows if all deleted successfully

-- ============================================
-- ALTERNATIVE: Delete by UID (if email deletion doesn't work)
-- ============================================

-- DELETE FROM auth.users
-- WHERE id IN (
--   'bc850866-df08-4616-8277-ff329da4318e',
--   'be79ed29-0d54-414d-8a67-95fd84cba5fa',
--   'fc883509-9db1-4911-9e9e-3654be30a815',
--   'a17d4d32-9468-47d6-b0df-16e2fb516146',
--   '42a3e20a-53d1-479f-92ce-fd4154800a54',
--   '29e7aeb0-1ce8-4362-9be2-13785bc63e42',
--   '2fc16cd6-e705-48db-a319-f8628119bd41'
-- );

-- ============================================
-- SIMPLEST: Delete ALL users
-- ============================================
-- If the above doesn't work, just delete everything:
-- ============================================

-- DELETE FROM auth.users;

