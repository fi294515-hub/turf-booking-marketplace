# Custom Domain Upgrade Guide (`.com` / `.com.bd`)

Your Turf Booking Marketplace currently runs on Vercel's free HTTPS subdomain:
`https://turf-booking-marketplace.vercel.app`

When you purchase a custom domain later (for example `turfbd.com` or `turfbd.com.bd`), follow these steps to switch smoothly with zero downtime:

---

## 1. Add the Domain in Vercel
1. Open **Vercel Dashboard → `turf-booking-marketplace` → Settings → Domains**.
2. Enter your domain (e.g., `turfbd.com` and `www.turfbd.com`) and click **Add**.
3. Follow Vercel's exact DNS instructions at your registrar (BTCL for `.com.bd`, or Cloudflare / Namecheap / GoDaddy for `.com`):
   - Apex domain (`@`): `A` record → `76.76.21.21` (or the current Vercel IP shown in the Domains panel)
   - `www` subdomain: `CNAME` → `cname.vercel-dns.com`
4. Wait for Vercel to automatically provision your free Let's Encrypt TLS/SSL certificate.

---

## 2. Update Application & Auth URLs Consistently
1. **Vercel Environment Variables:**
   - Update `NEXT_PUBLIC_APP_URL` (Production) to `https://your-custom-domain.com`.
   - Trigger a Production redeploy so auth links and canonical metadata use the new domain.
2. **Supabase Authentication → URL Configuration:**
   - Update **Site URL** to `https://your-custom-domain.com`.
   - Add Redirect URLs:
     - `https://your-custom-domain.com/auth/callback`
     - `https://your-custom-domain.com/reset-password`
3. **Google Cloud Console (Google Maps API Key):**
   - Under **Application restrictions → HTTP referrers**, add `https://your-custom-domain.com/*` and `https://www.your-custom-domain.com/*`.

---

## 3. Verify Post-Cutover
Run the production smoke suite against your new domain:
```bash
node scripts/prod-smoke.mjs https://your-custom-domain.com
```
