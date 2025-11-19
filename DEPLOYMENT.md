# Deployment Guide - Pokey

This guide will help you deploy your Pokey app to Vercel (recommended for Next.js apps).

## Prerequisites

- A GitHub account (or GitLab/Bitbucket)
- Your code pushed to a Git repository
- Your Supabase project URL and API key

## Option 1: Deploy to Vercel (Recommended)

Vercel is made by the Next.js team and offers the easiest deployment experience.

### Step 1: Push Your Code to GitHub

1. Initialize git (if not already done):
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   ```

2. Create a new repository on GitHub:
   - Go to https://github.com/new
   - Create a new repository (e.g., "pokey")
   - Don't initialize with README

3. Push your code:
   ```bash
   git remote add origin https://github.com/YOUR_USERNAME/pokey.git
   git branch -M main
   git push -u origin main
   ```

### Step 2: Deploy to Vercel

1. **Sign up/Login to Vercel:**
   - Go to https://vercel.com
   - Sign up with your GitHub account (or create an account)

2. **Import Your Project:**
   - Click "Add New..." → "Project"
   - Import your GitHub repository
   - Vercel will auto-detect it's a Next.js project

3. **Configure Environment Variables:**
   - In the "Environment Variables" section, add:
     - `NEXT_PUBLIC_SUPABASE_URL` = `https://yerojwzpfpbvmxbfngqu.supabase.co`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inllcm9qd3pwZnBidm14YmZuZ3F1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM0MzcyMjksImV4cCI6MjA3OTAxMzIyOX0.7f2NPl1p4ISt57lmC-yfhAS3HYsEqoNsIueSZEFUAug`
   - Make sure to select all environments (Production, Preview, Development)

4. **Deploy:**
   - Click "Deploy"
   - Wait for the build to complete (usually 1-2 minutes)
   - Your app will be live at `https://your-project-name.vercel.app`

### Step 3: Update Supabase Email Redirect URL

1. Go to your Supabase Dashboard → Authentication → URL Configuration
2. Add your Vercel URL to "Redirect URLs":
   - `https://your-project-name.vercel.app/auth/callback`
   - `https://your-project-name.vercel.app/dashboard`
3. Save the changes

## Option 2: Deploy to Other Platforms

### Netlify

1. Push code to GitHub
2. Go to https://netlify.com
3. Import your repository
4. Add environment variables
5. Deploy

### AWS (via Amplify)

1. Push code to GitHub
2. Go to AWS Amplify Console
3. Connect your repository
4. Add environment variables
5. Deploy

### Railway

1. Push code to GitHub
2. Go to https://railway.app
3. Create new project from GitHub
4. Add environment variables
5. Deploy

## Post-Deployment Checklist

- [ ] Test signup/login functionality
- [ ] Verify games can be created
- [ ] Test messaging functionality
- [ ] Update Supabase redirect URLs
- [ ] Test email confirmation (if enabled)
- [ ] Verify all database operations work

## Environment Variables Needed

Make sure these are set in your hosting platform:

```
NEXT_PUBLIC_SUPABASE_URL=https://yerojwzpfpbvmxbfngqu.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inllcm9qd3pwZnBidm14YmZuZ3F1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM0MzcyMjksImV4cCI6MjA3OTAxMzIyOX0.7f2NPl1p4ISt57lmC-yfhAS3HYsEqoNsIueSZEFUAug
```

## Custom Domain (Optional)

After deployment, you can add a custom domain:
1. Go to your Vercel project settings
2. Click "Domains"
3. Add your custom domain
4. Follow the DNS configuration instructions

## Troubleshooting

### Build Fails
- Check that all TypeScript errors are fixed
- Run `npm run build` locally to test
- Check build logs in Vercel dashboard

### Environment Variables Not Working
- Make sure variables start with `NEXT_PUBLIC_` for client-side access
- Redeploy after adding environment variables
- Check variable names match exactly

### Database Connection Issues
- Verify Supabase URL and API key are correct
- Check Supabase project is not paused
- Verify RLS policies are set up correctly

