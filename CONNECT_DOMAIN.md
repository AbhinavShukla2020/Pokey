# Connect playpokey.com Domain to Your Deployment

This guide will help you connect your GoDaddy domain `playpokey.com` to your Pokey app deployment.

## Prerequisites

- Your app must be deployed (Vercel, Netlify, Railway, etc.)
- Access to your GoDaddy account
- Access to your deployment platform dashboard

---

## Step 1: Add Domain in Your Deployment Platform

### If Using Vercel (Recommended for Next.js):

1. **Go to Vercel Dashboard:**
   - Visit https://vercel.com
   - Log in to your account
   - Select your Pokey project

2. **Add Custom Domain:**
   - Go to **Settings** → **Domains**
   - Click **Add Domain**
   - Enter `playpokey.com`
   - Click **Add**

3. **If Domain Shows "Invalid Configuration":**
   - Click on the domain name or click **Edit** next to `playpokey.com`
   - Look for a section showing **DNS Records** or **Configuration**
   - You'll see the DNS records you need to add to GoDaddy:
     - **Type:** `A` or `CNAME`
     - **Name:** `@` (for root domain) or `www` (for www subdomain)
     - **Value:** An IP address (for A record) or domain (for CNAME, e.g., `cname.vercel-dns.com`)
   - **Note these values** - you'll need them for Step 2

### If Using Netlify:

1. Go to your Netlify site dashboard
2. Click **Domain settings** → **Add custom domain**
3. Enter `playpokey.com`
4. Follow the DNS instructions provided

### If Using Railway:

1. Go to your Railway project
2. Click **Settings** → **Domains**
3. Add `playpokey.com`
4. Follow the DNS configuration instructions

---

## Step 2: Configure DNS in GoDaddy

1. **Log in to GoDaddy:**
   - Go to https://www.godaddy.com
   - Sign in to your account
   - Go to **My Products** → **Domains**
   - Click on `playpokey.com`
   - Click **DNS** or **Manage DNS**

2. **Add/Update DNS Records:**

   **For Vercel (most common):**
   
   - **Option A: Root Domain (playpokey.com)**
     - Find or add an **A Record**:
       - **Type:** `A`
       - **Name:** `@` (or leave blank)
       - **Value:** The IP address Vercel provided (usually `76.76.21.21`)
       - **TTL:** `600` (or default)
   
   - **Option B: CNAME (if Vercel provides a CNAME)**
     - Find or add a **CNAME Record**:
       - **Type:** `CNAME`
       - **Name:** `@` (or leave blank)
       - **Value:** The CNAME Vercel provided (e.g., `cname.vercel-dns.com`)
       - **TTL:** `600` (or default)
   
   - **For www subdomain (optional but recommended):**
     - Add a **CNAME Record**:
       - **Type:** `CNAME`
       - **Name:** `www`
       - **Value:** `cname.vercel-dns.com` (or what Vercel provides)
       - **TTL:** `600`

   **Important Notes:**
   - If you see existing A records pointing to GoDaddy's parking page, **delete them** or update them
   - You can only have ONE A record for `@` pointing to your deployment
   - DNS changes can take 24-48 hours to propagate, but usually work within 1-2 hours

3. **Save Changes:**
   - Click **Save** after adding/updating records
   - GoDaddy will confirm the changes

---

## Step 3: Wait for DNS Propagation

1. **Check DNS Status:**
   - Go back to your Vercel/Netlify/Railway dashboard
   - Check the domain status - it should show "Valid Configuration" or "Active"
   - DNS propagation can take 1-48 hours, but usually works within 1-2 hours

2. **Verify DNS Propagation:**
   - Use a tool like https://dnschecker.org
   - Enter `playpokey.com`
   - Check if the DNS records are propagating globally

---

## Step 4: Update Supabase Redirect URLs

Once your domain is connected and working, you need to update Supabase to allow authentication redirects:

1. **Go to Supabase Dashboard:**
   - Visit https://supabase.com/dashboard
   - Select your project
   - Go to **Authentication** → **URL Configuration**

2. **Add Redirect URLs:**
   - In the **Redirect URLs** section, add:
     - `https://playpokey.com/auth/callback`
     - `https://playpokey.com/dashboard`
     - `https://www.playpokey.com/auth/callback` (if you set up www)
     - `https://www.playpokey.com/dashboard` (if you set up www)

3. **Update Site URL (optional but recommended):**
   - Set **Site URL** to: `https://playpokey.com`

4. **Save Changes**

---

## Step 5: Test Your Domain

1. **Wait for DNS to propagate** (check status in your deployment platform)

2. **Test the domain:**
   - Visit `https://playpokey.com` in your browser
   - You should see your Pokey app

3. **Test authentication:**
   - Try signing up or logging in
   - Make sure redirects work after authentication

4. **Test HTTPS:**
   - Your deployment platform should automatically provision SSL certificates
   - Make sure `https://playpokey.com` works (not just `http://`)

---

## Troubleshooting

### Domain Not Working After 24 Hours

1. **Check DNS Records:**
   - Verify records in GoDaddy match what your deployment platform requires
   - Make sure there are no conflicting records

2. **Check Domain Status:**
   - In your deployment platform, check if the domain shows as "Valid" or "Active"
   - Look for any error messages

3. **Clear DNS Cache:**
   - On your computer, try: `sudo dscacheutil -flushcache` (Mac) or `ipconfig /flushdns` (Windows)
   - Or use a different network/device to test

### SSL Certificate Issues

- Most platforms (Vercel, Netlify) automatically provision SSL certificates
- Wait 5-10 minutes after domain is verified for SSL to activate
- If SSL doesn't work after 24 hours, contact your platform's support

### Authentication Redirects Not Working

- Make sure you added the correct redirect URLs in Supabase
- URLs must match exactly (including `https://` and trailing slashes)
- Try clearing your browser cache

### Still Having Issues?

1. **Check your deployment platform's documentation:**
   - Vercel: https://vercel.com/docs/concepts/projects/domains
   - Netlify: https://docs.netlify.com/domains-https/custom-domains/
   - Railway: https://docs.railway.app/guides/custom-domains

2. **Contact Support:**
   - Your deployment platform's support team
   - GoDaddy support if DNS issues persist

---

## Quick Checklist

- [ ] Added domain in deployment platform (Vercel/Netlify/Railway)
- [ ] Configured DNS records in GoDaddy
- [ ] Waited for DNS propagation (1-48 hours)
- [ ] Updated Supabase redirect URLs
- [ ] Tested domain in browser
- [ ] Tested authentication flow
- [ ] Verified HTTPS is working

---

## Current Configuration Notes

Your app uses:
- **Supabase URL:** `https://yerojwzpfpbvmxbfngqu.supabase.co`
- **Auth Callback:** `/auth/callback`
- **Dashboard:** `/dashboard`

Make sure these paths are included in your Supabase redirect URLs with your new domain!

