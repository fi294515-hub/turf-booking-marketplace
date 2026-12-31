# TurfBD Marketplace — Football Turf Booking Marketplace

TurfBD Marketplace is a full-stack, mobile-first online football turf discovery and booking marketplace built for **Bangladesh** (`Asia/Dhaka` UTC+6, `BDT` / `৳`). It connects **Customers**, **Turf Owners**, and **Platform Administrators** with PostgreSQL-enforced double-booking prevention, direct customer-to-owner payment verification, immutable platform commission accounting, and live daily booking analytics.

**Live Production URL:** [https://turf-booking-marketplace.vercel.app](https://turf-booking-marketplace.vercel.app)

---

## Features

- **Multi-Role System:** Strict server-side RBAC (`customer`, `owner`, `admin`) backed by Supabase Auth and PostgreSQL Row Level Security (RLS) across all 26 tables.
- **Customer Portal (`/account`, `/turfs`):**
  - Discover administrator-approved football turfs by name, city/area, price range, date, time, and facilities.
  - Interactive Google Maps integration with turf markers and one-click Google Maps directions.
  - Real-time server-validated slot availability with temporary reservation holds and locked price snapshots.
  - Direct customer-to-owner payment submission (`bKash`, `Nagad`, `Bank Transfer`, optional `Cash at Venue`) with private screenshot evidence uploads.
  - Save favorite turfs, rebook previous venues, submit verified post-match reviews, receive in-app notifications & upcoming match reminders, and file policy-based refund requests or booking disputes.
- **Turf Owner Dashboard (`/owner`):**
  - Manage assigned turfs, venue photo galleries, weekly operating hours, slot durations, time-period pricing rules, and maintenance blocked periods (protected against overwriting confirmed bookings).
  - Accept or reject incoming booking requests within configurable deadlines and manage cancellation requests.
  - Verify direct customer payments (viewing private 5-minute signed payment evidence links) or mark cash collected at the venue.
  - Track booking-wise commission accruals, monthly statements, and commission settlement submissions; reply to verified customer reviews and booking disputes.
- **Administrator Control Panel (`/admin`):**
  - **Live Analytics & Today's Dhaka Pulse (`/admin/analytics`):** Real-time database metrics strictly separating booking creation date, scheduled session date, payment verification date, and completion date, with date-range presets, peak-hour charts, owner/turf/area breakdowns, and formula-safe CSV exports.
  - **Marketplace Governance (`/admin/owners`, `/admin/turfs`):** Invite and verify turf owners, approve/reject/suspend turf listings, reassign ownership, and inspect immutable audit logs.
  - **Commission & Settlement Control (`/admin/commissions`):** Configure global and owner-specific commission percentages with effective dates, generate monthly statements, confirm owner settlements, append immutable adjustments/reversals, and export ledger CSVs.
  - **Trust & Moderation (`/admin/trust`):** Resolve booking disputes (with admin-only internal notes), decide refund requests under policy, and moderate reported reviews.
- **Booking & Security Guarantees:**
  - Database-level double-booking prevention via PostgreSQL `btree_gist` exclusion constraints and idempotent booking creation.
  - Automated server-side expiration of overdue holds and upcoming match reminders via Vercel Schedules (`Asia/Dhaka`).
  - Sliding-window rate limiting, strict CSP/HSTS/X-Frame-Options headers, magic-byte image validation, and zero secret exposure in client bundles.

---

## Tech Stack

- **Framework:** [Next.js 16](https://nextjs.org/) (App Router, Turbopack, Cache Components, Partial Prerendering)
- **Language & Validation:** [TypeScript](https://www.typescriptlang.org/) (strict mode) & [Zod](https://zod.dev/)
- **Styling & Icons:** [Tailwind CSS v4](https://tailwindcss.com/) & [Lucide React](https://lucide.dev/)
- **Database, Auth & Storage:** [PostgreSQL](https://www.postgresql.org/) hosted on [Supabase](https://supabase.com/) (`@supabase/ssr`, `@supabase/supabase-js`, Row Level Security, Private Storage Buckets)
- **Maps:** [Google Maps Platform](https://developers.google.com/maps)
- **Deployment & Scheduling:** [Vercel](https://vercel.com/) (Node.js 26 LTS, Fluid Compute `sin1`, Vercel Schedules, Web Analytics)

---

## Local Development

### Prerequisites

- Node.js 22+ (24/26 LTS recommended)
- npm
- A Supabase project (PostgreSQL + Auth + Storage)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/fi294515-hub/turf-booking-marketplace.git
   cd turf-booking-marketplace
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and fill in your credentials:
   ```bash
   cp .env.example .env.local
   ```
   Required variables:
   - `NEXT_PUBLIC_APP_URL`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(server-only — never expose in browser)*
   - `SCHEDULE_SECRET` / `CRON_SECRET` *(32+ character random secret for scheduled endpoints)*
   - `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` *(optional — HTTP-referrer restricted)*

4. **Apply database migrations:**
   Apply the ordered SQL migrations in [`supabase/migrations/`](supabase/migrations/) (`0001`–`0017`) to your Supabase PostgreSQL instance.

5. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) and verify health at [http://localhost:3000/api/health](http://localhost:3000/api/health).

### Verification Scripts

```bash
npm run typecheck                                              # TypeScript strict check
npm run lint                                                   # ESLint check
npm run build                                                  # Production Next.js build
node scripts/phase11-verify.mjs http://127.0.0.1:3000          # Security & 1,000-req load test
node scripts/prod-smoke.mjs https://turf-booking-marketplace.vercel.app
```

---

## Documentation

- [Project Architecture](docs/ARCHITECTURE.md)
- [Development Setup](docs/SETUP.md)
- [Database & Recovery Strategy](docs/DATABASE_AND_RECOVERY.md)
- [Security & Functional Test Report](docs/TEST_AND_SECURITY_REPORT.md)
- [Performance & Load Report](docs/PERFORMANCE_REPORT.md)
- [Production Operations Runbook](docs/OPERATIONS_RUNBOOK.md)
- [Custom Domain Upgrade Guide (`.com` / `.com.bd`)](docs/CUSTOM_DOMAIN_GUIDE.md)

---

## Future Roadmap

- Custom `.com` / `.com.bd` domain cutover (guide ready in `docs/CUSTOM_DOMAIN_GUIDE.md`).
- Automated transactional Email (Resend) and Bangladesh SMS (SSL Wireless) templates using the existing provider abstraction.
- Promotional discount codes and seasonal campaigns.
- Bilingual English / Bangla (`বাংলা`) marketplace toggle.
- Native mobile app wrapper (Capacitor / PWA push notifications).

---

## License

This project is proprietary and built for TurfBD Marketplace.
