# Troubleshooting: Email Confirmation Not Working

## Step-by-Step Diagnosis

### Step 1: Check if the user exists in Supabase

Run this SQL in Supabase SQL Editor:

```sql
SELECT 
  id,
  email,
  email_confirmed_at,
  created_at,
  CASE 
    WHEN email_confirmed_at IS NULL THEN 'UNCONFIRMED'
    ELSE 'CONFIRMED'
  END as status
FROM auth.users
WHERE email = 'your-email@example.com';
```

**What to look for:**
- If the user exists and `email_confirmed_at` is NULL → User needs confirmation
- If the user doesn't exist → You can sign up fresh
- If the user exists and is confirmed → Just log in

### Step 2: Check Email Confirmation Settings

1. Go to Supabase Dashboard → Authentication → Settings
2. Scroll to **Email Auth** section
3. Check if **"Enable email confirmations"** is ON or OFF

**If it's OFF:**
- Users are automatically confirmed
- No emails are sent
- You should be able to log in immediately after signup

**If it's ON:**
- Users need to confirm email
- Emails should be sent automatically
- Check Step 3 below

### Step 3: Check Email Delivery Issues

If email confirmation is enabled but you're not receiving emails:

1. **Check Spam/Junk Folder** - Supabase emails often go to spam
2. **Check Email Provider** - Some providers block automated emails
3. **Check Supabase Email Logs:**
   - Go to Supabase Dashboard → Authentication → Users
   - Find your user
   - Check if there are any email delivery errors

4. **Check SMTP Configuration:**
   - Go to Supabase Dashboard → Settings → Auth
   - Check if custom SMTP is configured
   - Default Supabase SMTP has rate limits

### Step 4: Try Resending Confirmation Email

**Option A: Via Supabase Dashboard**
1. Go to Authentication → Users
2. Find your email
3. Click on the user
4. Click "Resend confirmation email"

**Option B: Via SQL (check status first)**
Run `lib/supabase/resend-confirmation-email.sql` to see unconfirmed users

**Option C: Via App**
The app now has a resend function - when you try to sign up with an existing email, it will offer to resend.

### Step 5: Common Issues and Solutions

#### Issue: "User already exists" error
**Solution:** Delete the old account using `lib/supabase/delete-auth-user.sql`

#### Issue: Email confirmation is enabled but no email arrives
**Solutions:**
1. Check spam folder
2. Wait a few minutes (email delivery can be delayed)
3. Try resending via Dashboard
4. Disable email confirmation for development (see Step 2)
5. Use a different email address

#### Issue: User exists but can't log in
**Check:**
1. Is the email confirmed? (see Step 1)
2. Are you using the correct password?
3. Try resetting password: Authentication → Users → Reset Password

#### Issue: User confirmed but profile doesn't exist
**Solution:** The trigger should create it automatically. If not:
1. Check if trigger exists: Run `lib/supabase/fix-trigger-and-confirmation.sql`
2. Manually create profile or wait for trigger

### Step 6: Quick Fixes

**For Development (Quickest):**
1. Disable email confirmation in Supabase Dashboard
2. Delete old accounts if needed
3. Sign up again - you'll be automatically logged in

**For Testing Email Flow:**
1. Use a real email address (Gmail, Outlook, etc.)
2. Check spam folder
3. Wait 1-2 minutes for email delivery
4. Use the confirmation link in the email

**For Production:**
1. Set up custom SMTP (recommended by Supabase)
2. Keep email confirmation enabled
3. Monitor email delivery in Dashboard

## Still Not Working?

1. **Check Browser Console** - Look for any JavaScript errors
2. **Check Network Tab** - See if the signup request is successful
3. **Check Supabase Logs** - Dashboard → Logs → Auth Logs
4. **Verify Environment Variables** - Make sure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set correctly

## Diagnostic Queries

Run these in Supabase SQL Editor to get full diagnostics:

```sql
-- See all users
SELECT * FROM auth.users ORDER BY created_at DESC;

-- See all profiles
SELECT * FROM public.users ORDER BY created_at DESC;

-- See users without profiles
SELECT au.* 
FROM auth.users au
LEFT JOIN public.users pu ON au.id = pu.id
WHERE pu.id IS NULL;
```

