# Development Setup Instructions

## 1. Prerequisites

- **Node.js:** `22.x`, `24.x`, or `26.x` LTS (verified locally on `v26.15.1`)
- **npm:** `10+` (verified locally on `11.21.3`)
- **Git:** Required for version control and Vercel Git integration (currently not installed on `PATH` on this machine — install from https://git-scm.com/download/win)
- **Supabase Account / CLI:** Required starting in Phase 1
- **Vercel CLI (optional):** Installed globally for local linking and deployments

> **Windows PowerShell Note:** If Windows PowerShell blocks unsigned `.ps1` shims (`npm.ps1`, `npx.ps1`, `vercel.ps1`), run the `.cmd` wrappers directly: `npm.cmd`, `npx.cmd`, `vercel.cmd` (or run inside Command Prompt / Git Bash).

---

## 2. Local Installation & Environment Setup

1. Install dependencies:
   ```powershell
   npm.cmd install
   ```

2. Create your local environment file from the template:
   ```powershell
   Copy-Item .env.example .env.local
   ```

3. Fill in `.env.local` as integrations are enabled in each phase:
   - **Phase 0:** No external credentials required; the app runs locally with defaults.
   - **Phase 1+:** Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
   - **Phase 3+:** Add a browser-restricted `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`.
   - **Phase 6+:** Add a 32-byte random `SCHEDULE_SECRET`.
   - **Phase 9+:** Configure email (`EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM`) and optional Bangladesh SMS provider credentials.

> **Security Rule:** `.gitignore` blocks all `.env*` files except `.env.example`. Never commit `.env.local` or paste service-role keys into client components.

---

## 3. Available Scripts

| Command | Purpose |
| --- | --- |
| `npm.cmd run dev` | Start Next.js development server at `http://localhost:3000` |
| `npm.cmd run typecheck` | Run strict TypeScript type checking (`tsc --noEmit`) |
| `npm.cmd run lint` | Run ESLint (Next.js Core Web Vitals + TypeScript rules) |
| `npm.cmd run build` | Build production bundle and verify route/server compilation |
| `npm.cmd run start` | Serve the compiled production build locally |

---

## 4. Operational Health Check

With the dev or production server running, visit or request:
- `GET http://localhost:3000/api/health`

It returns JSON with service status, active phase, `Asia/Dhaka` timezone metadata, and boolean integration readiness flags (without exposing any secret values).

---

## 5. Git & Version Control Initialization

Because `git` was not detected on `PATH` during Phase 0, initialize the repository once Git is installed:

```powershell
git init -b main
git add .
git status   # Verify NO .env.local or secret files are staged
git commit -m "chore(phase-0): establish Next.js marketplace foundation"
```

Recommended branch strategy:
- `main` — Production branch (deploys to Vercel Production)
- `staging` (optional) — Pre-release QA branch
- `phase/<n>-<slug>` or `feat/<slug>` — Short-lived working branches that generate isolated Vercel Preview deployments
