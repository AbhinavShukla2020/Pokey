# Fix: Not Receiving Confirmation Email

## The Problem

You're not receiving confirmation emails because:

1. **Your old account still exists in `auth.users`**: When you ran `clear-database-safe.sql`, it only cleared the `public` tables (users, games, messages, etc.) but **kept all accounts in `auth.users`**.

2. **Supabase won't create duplicate accounts**: When you try to sign up with an email that already exists in `auth.users`, Supabase will:
   - Return an error (user already exists)
   - NOT send a new confirmation email
   - NOT create a new account

3. **The old account might be unconfirmed**: If your previous signup attempt didn't complete email confirmation, the account exists but is unconfirmed, and Supabase won't resend the email automatically.

## Solutions

### Solution 1: Delete the Old Account (Recommended)

1. Go to your Supabase Dashboard → SQL Editor
2. Run the SQL script: `lib/supabase/delete-auth-user.sql`
3. Replace `'your-email@example.com'` with your actual email address
4. Execute the query
5. Try signing up again

**Or manually delete via Dashboard:**
1. Go to Supabase Dashboard → Authentication → Users
2. Find your email address
3. Click the three dots (⋯) → Delete user
4. Try signing up again

### Solution 2: Disable Email Confirmation (Development Only)

If you're in development and don't need email confirmation:

1. Go to Supabase Dashboard → Authentication → Settings
2. Scroll to **Email Auth** section
3. Toggle **"Enable email confirmations"** to OFF
4. Click Save
5. Now you can sign up without email confirmation

**Note:** Re-enable this for production!

### Solution 3: Use a Different Email

Simply use a different email address for testing. This is the quickest workaround.

### Solution 4: Manually Confirm the Existing Account

If you want to keep the existing account:

1. Go to Supabase Dashboard → Authentication → Users
2. Find your email address
3. Click on the user
4. Click **"Confirm email"** or set `email_confirmed_at` manually
5. You can then log in with your existing password

## Why This Happened

The `clear-database-safe.sql` script is designed to keep `auth.users` intact (for safety), but this means:
- Old authentication accounts remain
- You can't reuse those email addresses for new signups
- Unconfirmed accounts block new signups with the same email

## Prevention

For future testing, you have two options:

1. **Use `clear-database.sql`** (which has an optional line to delete auth users)
2. **Delete specific users** using `delete-auth-user.sql` before clearing data
3. **Use different email addresses** for each test account

## Check Your Current Users

To see all users in your database, run this in SQL Editor:

```sql
SELECT 
  id,
  email,
  email_confirmed_at,
  created_at,
  raw_user_meta_data
FROM auth.users
ORDER BY created_at DESC;
```

This will show you all accounts and their confirmation status.

