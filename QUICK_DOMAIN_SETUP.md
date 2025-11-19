# Quick Domain Setup: playpokey.com

## Step-by-Step Instructions

### Step 1: Get DNS Info from Vercel

1. In Vercel, you should see `playpokey.com` with "Invalid Configuration"
2. Click on `playpokey.com` or click "Edit"
3. Look for a section that shows DNS records - it might say:
   - "Configure your domain"
   - "DNS Records"
   - "Add these records to your DNS provider"
4. **Write down:**
   - **Type:** (A or CNAME)
   - **Name:** (usually `@` or blank)
   - **Value:** (IP address or domain like `cname.vercel-dns.com`)

### Step 2: Add DNS Record in GoDaddy

1. In GoDaddy, go to: **My Products** → **Domains** → Click `playpokey.com`
2. Click **DNS** or **Manage DNS**
3. Scroll to find existing DNS records
4. **Delete any existing A records** for `@` that point to GoDaddy (usually IPs like 50.63.202.x)
5. Click **Add** or **+** to create new record
6. Fill in:
   - **Type:** Select `A` or `CNAME` (match what Vercel showed)
   - **Name:** Enter `@` (or leave blank if that's what Vercel shows)
   - **Value:** Enter the IP address or domain from Vercel
   - **TTL:** Leave as default (usually 600)
7. Click **Save**

### Step 3: Wait for DNS to Update

1. Wait 5-60 minutes (can take up to 48 hours)
2. In Vercel, click **Refresh** next to `playpokey.com`
3. Status should change from "Invalid Configuration" to "Valid Configuration" ✅

### Step 4: Update Supabase (After Domain is Valid)

1. Go to https://supabase.com/dashboard
2. Select your project
3. Go to **Authentication** → **URL Configuration**
4. In **Redirect URLs**, add:
   - `https://playpokey.com/auth/callback`
   - `https://playpokey.com/dashboard`
5. Click **Save**

### Step 5: Test

1. Visit `https://playpokey.com` in your browser
2. Your app should load!
3. Test login/signup to make sure redirects work

---

## Common Vercel DNS Values

**If Vercel shows an A record:**
- Type: `A`
- Name: `@`
- Value: Usually `76.76.21.21` or similar IP

**If Vercel shows a CNAME:**
- Type: `CNAME`
- Name: `@`
- Value: Usually `cname.vercel-dns.com` or similar

---

## Troubleshooting

**Can't find DNS records in Vercel?**
- Try clicking directly on the domain name
- Look for a "Configuration" tab
- Check for a help/info icon

**DNS not updating after 1 hour?**
- Double-check the values match exactly
- Make sure you deleted old A records
- Try using a different network/device to test

**Still showing "Invalid Configuration"?**
- Verify the DNS record in GoDaddy is saved correctly
- Wait longer (up to 48 hours)
- Check GoDaddy's DNS propagation status

