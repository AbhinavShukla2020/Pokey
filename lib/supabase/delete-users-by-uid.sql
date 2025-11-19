-- ============================================
-- DELETE USERS BY UID (Most Reliable Method)
-- ============================================
-- This deletes the specific users by their UIDs
-- This is more reliable than deleting by email
-- ============================================

-- Delete all 7 users by their UIDs
DELETE FROM auth.users
WHERE id IN (
  'bc850866-df08-4616-8277-ff329da4318e',
  'be79ed29-0d54-414d-8a67-95fd84cba5fa',
  'fc883509-9db1-4911-9e9e-3654be30a815',
  'a17d4d32-9468-47d6-b0df-16e2fb516146',
  '42a3e20a-53d1-479f-92ce-fd4154800a54',
  '29e7aeb0-1ce8-4362-9be2-13785bc63e42',
  '2fc16cd6-e705-48db-a319-f8628119bd41'
);

-- Verify deletion
SELECT 
  COUNT(*) as total_users_remaining
FROM auth.users;

-- Should show 0 if all deleted successfully

-- Also verify the specific UIDs are gone
SELECT 
  id,
  email
FROM auth.users
WHERE id IN (
  'bc850866-df08-4616-8277-ff329da4318e',
  'be79ed29-0d54-414d-8a67-95fd84cba5fa',
  'fc883509-9db1-4911-9e9e-3654be30a815',
  'a17d4d32-9468-47d6-b0df-16e2fb516146',
  '42a3e20a-53d1-479f-92ce-fd4154800a54',
  '29e7aeb0-1ce8-4362-9be2-13785bc63e42',
  '2fc16cd6-e705-48db-a319-f8628119bd41'
);

-- Should return 0 rows

