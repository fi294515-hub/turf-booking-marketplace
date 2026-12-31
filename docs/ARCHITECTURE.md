# Project Architecture Document — TurfBD Marketplace

**Status:** Phase 0 — Foundation Complete
**Target Market:** Bangladesh (`Asia/Dhaka`, UTC+6, Currency: `BDT` / `৳`)
**Initial Capacity Target:** ~1,000 users (designed for horizontal growth without rewrite)
**Deployment Target:** Vercel (Node.js 26 LTS on Fluid Compute) + Supabase PostgreSQL

---

## 1. Phase 0 Repository Audit Findings

An audit of `d:\workspace\Turf` prior to scaffolding confirmed:
- The workspace was completely empty (0 files, no existing codebase, no `.git` repository).
- Local environment verified: Node.js `v26.15.1`, npm `11.21.3`, Vercel CLI installed globally.
- Local gap identified: `git` is not currently installed on `PATH` on this workstation (see `docs/SETUP.md` for initializing version control once Git is installed).
- Security & architectural guardrails were established from day one before writing business features.

---

## 2. Technology Stack & Documented Dependency Versions

| Layer | Technology | Installed Version | Notes |
| --- | --- | --- | --- |
| Framework | Next.js (App Router + Turbopack) | `16.5.3` | Node.js runtime on Vercel Fluid Compute (avoid deprecated Edge runtime) |
| UI Runtime | React / React DOM | `19.3.1` | Server Components by default; Client Components only where interactive |
| Language | TypeScript | `^5` (`strict: true`) | Zero implicit `any`, server/client module isolation |
| Styling | Tailwind CSS + `@tailwindcss/turbopack` | `4.3.3` | Mobile-first responsive design system |
| Validation | Zod | `^4` (installed via `zod`) | Shared server-side input & environment validation |
| Server Isolation | `server-only` | latest | Compile-time guard preventing server secrets in browser bundles |
| Icons & Class Utils | `lucide-react`, `clsx`, `tailwind-merge` | latest | Consistent commercial UI primitives |
| Database & Auth (Phase 1+) | Supabase PostgreSQL, Auth, Storage, Realtime | Planned Phase 1 | Strict RLS policies on all protected tables |
| Maps (Phase 3+) | Google Maps Platform | Planned Phase 3 | Restricted browser key + optional IP-restricted server key |
| Scheduled Jobs (Phase 6+) | Vercel Schedules (`schedules` in `vercel.json`) | Planned Phase 6 | Server-side hold expiration (replaces legacy Cron Jobs) |

---

## 3. Modular Folder Structure

```text
.
├── docs/
│   ├── ARCHITECTURE.md         # System design, RBAC, data model & security rules
│   ├── SETUP.md                # Local development, PowerShell & Git setup
│   └── DEPLOYMENT.md           # Environment strategy & Vercel/Supabase rollout plan
├── public/                     # Static public assets
├── src/
│   ├── app/
│   │   ├── (public)/           # Customer-facing marketplace (home, search, turf details, policies)
│   │   ├── (auth)/             # Login, registration, verification, password reset, owner invite
│   │   ├── (customer)/         # Customer dashboard (/account/*)
│   │   ├── (owner)/            # Turf owner portal (/owner/*)
│   │   ├── (admin)/            # Platform administrator control panel (/admin/*)
│   │   ├── api/
│   │   │   └── health/         # Operational health endpoint
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── ui/                 # Accessible design-system primitives (buttons, badges, dialogs, skeletons)
│   │   ├── layout/             # Navigation bars, sidebars, footers, portal shells
│   │   └── features/           # Domain UI modules (turfs, booking, payments, commissions, analytics)
│   ├── lib/
│   │   ├── config/
│   │   │   ├── constants.ts    # Locale, timezone, status labels, policy defaults
│   │   │   ├── env.client.ts   # Validated NEXT_PUBLIC_* schema
│   │   │   └── env.server.ts   # `server-only` validated secrets schema
│   │   ├── supabase/           # Phase 1: browser client, server cookie client, service-role admin client
│   │   ├── utils/
│   │   │   ├── cn.ts           # Tailwind class merging
│   │   │   ├── currency.ts     # Exact integer paisa & BDT (৳) formatting (no float finance math)
│   │   │   └── datetime.ts     # Asia/Dhaka formatting & UTC day-boundary helpers
│   │   └── validators/         # Phase 1+: Zod request & form schemas
│   ├── services/               # Phase 1+: Server-side business logic (booking, payments, commissions, analytics)
│   └── types/
│       └── domain.ts           # Core marketplace enums & domain interfaces
├── supabase/
│   └── migrations/             # Phase 1+: Versioned SQL schema & RLS migrations
├── .editorconfig
├── .env.example                # Safe environment variable template
├── .gitignore                  # Ignores .env*, tracks !.env.example
├── eslint.config.mjs
├── next.config.ts              # Security headers + Next.js 16 config
├── package.json
└── tsconfig.json
```

> **Next.js 16 Convention:** Route-level auth guards introduced in Phase 2 will use `src/proxy.ts` (Next.js 16's replacement for deprecated `middleware.ts`), backed by server-side session and role checks inside every Server Action, Route Handler, and Supabase RLS policy.

---

## 4. Core Architectural Principles & Guardrails

### 4.1 Three-Role Access Control (RBAC + RLS)
- **Customer (`customer`):** Public browsing of approved/active turfs only; read/write access strictly limited to own profile, bookings, payment submissions, favorites, reviews, and notifications.
- **Turf Owner (`owner`):** Managed onboarding via Admin invitation; read/write access strictly isolated to assigned turfs, their availability, incoming booking requests, customer payment verification for those bookings, and own commission statements. Cannot self-approve listings or view other owners' data.
- **Administrator (`admin`):** Platform-wide governance via verified server-side role checks and audit-logged operations. Never rely on client-supplied role fields or hidden UI buttons.

### 4.2 Database & Financial Integrity (Phase 1 & Phase 8 Blueprint)
All 24 core tables specified in PRD Section 14 will live in Supabase PostgreSQL with:
- UUID primary keys, strict foreign keys, `created_at`/`updated_at` UTC timestamps (`timestamptz`), and query-aligned composite indexes.
- Monetary values stored as `NUMERIC(12,2)` in PostgreSQL and processed as exact strings or integer paisa (`src/lib/utils/currency.ts`) — never IEEE-754 floating-point math.
- **Price Snapshots:** Captured at booking request creation so future owner price edits never silently alter active bookings.
- **Immutable Commission Ledger:** Append-only ledger (`accrual`, `adjustment`, `reversal`, `settlement`) preserving the historical commission rate on every eligible booking. Never delete or overwrite financial records.

### 4.3 Double-Booking Prevention & Expiration (Phase 6 Blueprint)
- Server-side availability validation inside PostgreSQL transactions.
- Database-level concurrency protection (PostgreSQL exclusion constraint / `SELECT ... FOR UPDATE` row locking over active booking time ranges for a turf).
- Idempotency key on booking creation requests + unique human-readable booking references.
- Configurable temporary hold deadlines (default 15 min owner response, 15 min customer payment) read from `platform_settings`.
- Reliable server-side expiration via **Vercel Schedules** hitting a secret-protected internal endpoint (`SCHEDULE_SECRET`), never depending on open browser tabs.

### 4.4 Timezone & Reporting Semantics (`Asia/Dhaka`)
- All timestamps are persisted in UTC (`timestamptz`).
- All business reporting ("Today's bookings", monthly commission statements, peak booking hours) computes exact UTC intervals from `Asia/Dhaka` (`UTC+6`) calendar boundaries using `getDhakaDayUtcBounds()`.
- Analytics strictly separate:
  1. `created_at` (booking creation date)
  2. `session_date` (scheduled turf session date)
  3. `payment_verified_at` (payment verification date)
  4. `completed_at` (booking completion date)

### 4.5 Security Baseline
- `src/lib/config/env.server.ts` imports `server-only`, guaranteeing a build failure if any server secret (`SUPABASE_SERVICE_ROLE_KEY`, `SCHEDULE_SECRET`, etc.) is imported by a client module.
- Baseline HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `poweredByHeader: false`) configured in `next.config.ts`.
- Private booking/payment data must always return `Cache-Control: no-store` and never be shared across users via public caches.

---

## 5. Coding Standards

1. **TypeScript Strictness:** `strict: true` required; run `npm run typecheck` before every phase sign-off.
2. **Server-First Data Flow:** Fetch data in Server Components or authenticated server services (`src/services/`); validate all external inputs with Zod (`src/lib/validators/`).
3. **No Hardcoded Policies:** Read deadlines, commission rates, and cash-payment toggles from `platform_settings` (never hardcode business rules inside UI/API code).
4. **No Mock Data in Production:** Never fabricate counts, reviews, or bookings. Any temporary seed data must be explicitly separated into seed scripts.
5. **Accessible UI States:** Every screen must define loading skeletons, empty states, error states, and non-color-only status badges.
6. **Versioned Migrations Only:** All database schema and RLS changes must be added as sequential SQL files in `supabase/migrations/`.

---

## 6. Phased Roadmap

- **Phase 0 (Complete):** Audit, Next.js foundation, folder structure, env templates, standards, architecture & deployment docs.
- **Phase 1:** Supabase PostgreSQL schema (24 tables), migrations, indexes, RLS policies, service layer, validation.
- **Phase 2:** Supabase Auth, customer/owner/admin login, owner invitations, `src/proxy.ts` route protection, account suspension.
- **Phase 3:** Public homepage, turf discovery, filters/sorting, turf details, Google Maps integration, favorites.
- **Phase 4:** Admin owner management, turf onboarding & approval workflow, audit logging.
- **Phase 5:** Owner dashboard, facility editing, operating hours, pricing rules, blocked periods, booking calendar.
- **Phase 6:** Transactional booking engine, double-booking exclusion, holds, Vercel Schedules expiration, status history.
- **Phase 7:** Direct customer payment submission (bKash/Nagad/Bank/Cash), evidence storage, owner verification & audit trail.
- **Phase 8:** Immutable commission ledger, owner & admin statements, settlements, adjustments, CSV export.
- **Phase 9:** Centralized notifications (in-app/email/SMS abstraction), eligible reviews, cancellations, refunds, disputes.
- **Phase 10:** Live admin analytics ("Today's bookings" in `Asia/Dhaka`), Realtime/controlled refresh, CSV reports.
- **Phase 11:** Functional, RBAC/RLS security, concurrency/double-booking, and ~1,000-user load testing.
- **Phase 12:** Production Supabase & Vercel launch, domain/HTTPS, restricted Google Maps keys, backups & monitoring.
