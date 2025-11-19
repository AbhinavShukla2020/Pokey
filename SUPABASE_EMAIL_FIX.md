# Fix Supabase Email Bounce Issue

You're getting this email because Supabase sends confirmation emails when users sign up, and test/invalid emails are bouncing back.

## Quick Fix: Disable Email Confirmation (Development)

1. Go to your Supabase dashboard: https://supabase.com/dashboard/project/yerojwzpfpbvmxbfngqu
2. Click **Authentication** in the left sidebar
3. Click **Settings** (or go to Authentication → Settings)
4. Scroll down to **Email Auth** section
5. Find **"Enable email confirmations"** toggle
6. **Turn it OFF** (disable it)
7. Click **Save**

This will prevent Supabase from sending confirmation emails during development.

## Alternative: Use Real Email Addresses

If you want to keep email confirmation enabled:
- Use real, valid email addresses when testing
- Don't use fake emails like "test@test.com"
- Use your own email or a test email service

## For Production

When you're ready for production:
- Re-enable email confirmations
- Set up a custom SMTP provider (recommended by Supabase)
- Use proper email validation in your app

