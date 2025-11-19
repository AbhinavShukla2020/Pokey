# How to Enable Auto-Deployment

Auto-deployment automatically deploys your app whenever you push to GitHub. Here's how to set it up:

## For Vercel (Recommended for Next.js)

### If You Haven't Deployed Yet:

1. **Go to Vercel:**
   - Visit https://vercel.com
   - Sign up/Login with your GitHub account

2. **Import Your Project:**
   - Click "Add New..." → "Project"
   - Find and select your `Pokey` repository
   - Click "Import"

3. **Configure Environment Variables:**
   - Add these environment variables:
     - `NEXT_PUBLIC_SUPABASE_URL` = `https://yerojwzpfpbvmxbfngqu.supabase.co`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inllcm9qd3pwZnBidm14YmZuZ3F1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM0MzcyMjksImV4cCI6MjA3OTAxMzIyOX0.7f2NPl1p4ISt57lmC-yfhAS3HYsEqoNsIueSZEFUAug`
   - Make sure to select all environments (Production, Preview, Development)

4. **Deploy:**
   - Click "Deploy"
   - **Auto-deployment is enabled by default!** Every push to `main` will auto-deploy.

### If You Already Have a Vercel Project:

1. **Check Auto-Deployment Settings:**
   - Go to your Vercel Dashboard
   - Select your project
   - Go to **Settings** → **Git**
   - Make sure "Production Branch" is set to `main`
   - Verify "Automatic deployments from Git" is enabled

2. **Enable Auto-Deployment (if disabled):**
   - In Settings → Git
   - Toggle ON "Automatic deployments from Git"
   - Make sure your GitHub repository is connected

3. **Test It:**
   - Make a small change and push to `main`
   - Go to Vercel Dashboard → Deployments
   - You should see a new deployment start automatically

## For Netlify

1. **Go to Netlify Dashboard:**
   - Visit https://app.netlify.com
   - Sign up/Login with GitHub

2. **Add New Site:**
   - Click "Add new site" → "Import an existing project"
   - Select "GitHub" and authorize
   - Choose your `Pokey` repository

3. **Build Settings:**
   - Build command: `npm run build`
   - Publish directory: `.next`
   - Click "Deploy site"

4. **Auto-deployment is enabled by default!**

## For Railway

1. **Go to Railway:**
   - Visit https://railway.app
   - Sign up/Login with GitHub

2. **New Project:**
   - Click "New Project"
   - Select "Deploy from GitHub repo"
   - Choose your `Pokey` repository

3. **Configure:**
   - Railway auto-detects Next.js
   - Add environment variables in the Variables tab
   - **Auto-deployment is enabled by default!**

## Verify Auto-Deployment is Working

1. **Make a test change:**
   ```bash
   # Make a small change to any file
   echo "// test" >> app/page.tsx
   git add .
   git commit -m "Test auto-deployment"
   git push
   ```

2. **Check your deployment platform:**
   - Vercel: Go to Dashboard → Deployments (should see new deployment)
   - Netlify: Go to Site → Deployments (should see new deployment)
   - Railway: Go to Project → Deployments (should see new deployment)

3. **Wait 1-2 minutes** for the build to complete

4. **Visit your live site** - the changes should be there!

## Troubleshooting

### Auto-deployment not working?

1. **Check GitHub connection:**
   - Make sure your deployment platform has access to your GitHub repo
   - Re-authorize if needed

2. **Check branch settings:**
   - Make sure you're pushing to the branch that triggers deployments (usually `main`)

3. **Check build logs:**
   - Look at the deployment logs for errors
   - Fix any build errors

4. **Manual trigger:**
   - Most platforms have a "Redeploy" button you can use manually

## Current Status

Since you just pushed to GitHub, if you have Vercel/Netlify/Railway connected:
- ✅ Your latest changes should be deploying now
- ✅ Future pushes to `main` will auto-deploy
- ✅ You can check the deployment status in your platform's dashboard

