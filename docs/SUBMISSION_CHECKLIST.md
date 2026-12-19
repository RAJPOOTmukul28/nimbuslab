# NimbusLab — Deployment, Submission & Viva Guide

## 1. Zero-Cost Cloud Deployment (No Card Needed)

### Step A: Database — Neon Free Postgres (3 min)
1. Go to https://neon.tech → Sign up with your **college email** (no card).
2. Create project `nimbuslab`.
3. Copy the **Connection String** (`postgresql://...?sslmode=require`).

### Step B: Backend — Render Free Web Service (5 min)
1. Push your repo to a **public** GitHub repository (from your own GitHub account).
2. Go to https://render.com → Sign up with GitHub (no card).
3. Click **New → Blueprint** (uses `render.yaml`) OR **New → Web Service**:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** `Free`
   - **Health Check Path:** `/health`
4. Add Environment Variables on Render:
   - `DATABASE_URL` = your Neon connection string
   - `DB_SSL` = `true`
   - `JWT_SECRET` = any long random string
   - `ROLL_NO` = your actual university roll number
   - `CORS_ORIGIN` = `https://your-vercel-app.vercel.app` (update right after Step C)
   - *(Optional AI Bonus)* `HF_API_KEY` = free Hugging Face token (no card)
5. Open `https://<your-render-url>/health` and verify:
   ```json
   { "roll_no": "2300320100XXX", "problem": 1, "commit": "a1b2c3d", "status": "ok", "db": "connected" }
   ```
   *(On startup, `initDb()` automatically creates all tables and seeds the 4 hosts, demo accounts, and initial VMs!)*

### Step C: Frontend — Vercel Hobby (3 min)
1. Go to https://vercel.com → Sign up with GitHub (no card).
2. Click **Add New → Project** → Import your public `nimbuslab` repo.
3. Configure:
   - **Framework Preset:** `Vite`
   - **Root Directory:** `frontend`
   - **Environment Variable:** `VITE_API_URL` = `https://<your-render-url>` *(NO trailing slash)*
4. Deploy! Then copy your Vercel URL back into Render's `CORS_ORIGIN` env var.

---

## 2. Steady Git Commit Strategy (Earns Marks in Code Quality!)

Instead of pushing everything in one giant commit right before Hour 48, push in logical milestones spread across your work window:
1. Initial project setup + `systemConfig.js` + `GET /health`
2. PostgreSQL schema, seeding, auth & tenant isolation
3. Placement algorithms (Best-Fit/First-Fit), VM lifecycle & live migration
4. Event-log billing + automated unit/API tests
5. Bonus features (Consolidation, Auto-scaling, Heatmap, AI sizing)
6. React frontend console UI
7. Architecture diagram, final `README.md`, and live deploy verification

**Rule:** Do **NOT** push or redeploy after Hour 48!

---

## 3. 2–3 Minute Demo Video Script

| Time | What to Show on Screen |
|---|---|
| `0:00 – 0:20` | Open live Vercel URL & `/health` JSON tab showing `roll_no`, `problem: 1`, and commit SHA matching GitHub |
| `0:20 – 0:50` | **Admin Dashboard:** Show 4 hosts (`16c/32GB` physical, `24 vCPU/32GB` after `1.5×` overcommit), used/free bars |
| `0:50 – 1:25` | **Create VM + AI Sizing + Rejections:** Use AI prompt `"a Linux machine for a Python lab of 40 students"`, launch VM under Best-Fit; switch to First-Fit; try creating a `32 GB` VM to show exact rejection reason |
| `1:25 – 1:55` | **Lifecycle & Migration:** Stop a VM (resources free, stays on host), live-migrate a running VM, inspect `Event Log` |
| `1:55 – 2:20` | **Tenant Isolation & Billing:** Log in as `cselaba@nimbuslab.edu`, show only own VMs & expandable event-log bill intervals |
| `2:20 – 2:50` | **Bonus Features:** Click `Consolidate Hosts` (show energy saved W/kWh/₹), trigger `Auto-Scaling` above threshold, open `Heatmap` |

Upload as **Unlisted YouTube** or **Google Drive (Anyone with link can view)**.

---

## 4. Submission Form Copy-Paste Sheet

- **Problem chosen:** `1 NimbusLab`
- **Architecture diagram upload:** `docs/architecture-diagram.png` (or `.svg`)
- **Cloud services used for each layer:** `Frontend: Vercel Hobby (PaaS); Backend: Render Free Web Service (PaaS); Database: Neon Free PostgreSQL (DBaaS); Code/CI-CD: GitHub Public Repo (SaaS); Optional AI: Hugging Face Inference Router API`
- **Test login for evaluators:** `Admin: admin@nimbuslab.edu / admin123 | Tenant (CSE Lab A): cselaba@nimbuslab.edu / tenant123 | Tenant (AIML 1): aiml1@nimbuslab.edu / tenant123`
- **AI tools used and what for:** `Antigravity (Google DeepMind) used to assist with scaffolding, API/UI boilerplate, tests, and documentation drafting. All code was reviewed, tested, and deployed by me.`

---

## 5. 3-Minute Viva Cheat Sheet

- **Where are the Page 1 parameters?** `backend/src/config/systemConfig.js` — change e.g. `CPU_OVERCOMMIT_RATIO` or `BILLING_RATES` there, commit, and Render auto-redeploys.
- **How does Best-Fit vs First-Fit work?** In `backend/src/services/placementService.js`: `first-fit` picks the earliest host (`Host-1`→`Host-4`) that fits; `best-fit` sorts fitting hosts by smallest leftover RAM (tie-break: leftover vCPU).
- **Why isn't RAM overcommitted?** RAM thrashing/OOM crashes running lab VMs directly, whereas vCPUs can time-share physical cores safely at `1.5×`.
- **How is billing calculated?** In `backend/src/services/billingService.js`: pairs chronological `CREATED`/`STARTED` events with `STOPPED`/`TERMINATED` events from PostgreSQL `vm_events` (never `now - created_at`).
- **How is tenant isolation enforced?** JWT carries `role` and `tenantId`; backend middleware checks `req.user.tenantId === targetTenantId` on every `/api/vms` and `/api/tenants/:id/bill` route, returning `403`.
- **How does it survive redeploys?** Stateless Node.js server; every VM, host state, metric, and event lives in Neon PostgreSQL.
- **After submission (7 days):** Open the live frontend URL **once a day** so Render/Supabase don't sleep or pause!
