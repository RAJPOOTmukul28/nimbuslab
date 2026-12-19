# NimbusLab — Mini IaaS Console

## 1. Project Overview

- **Project Name:** NimbusLab
- **Student Name:** MUKUL RAJPOOT
- **University Roll Number:** `2500321530119`
- **Section:** `CSE AIML` (CSE AIML - 3)
- **Problem Chosen:** Problem 1 · NimbusLab (Mini IaaS Console)
- **Summary (≤15 words):** Simulated multi-tenant IaaS console managing VMs, live migration, autoscaling, and event-log billing.

---

## 2. System Parameters

All Page 1 system parameters live in **one single config file**: [`backend/src/config/systemConfig.js`](backend/src/config/systemConfig.js)

| Parameter | Value | Constant in `systemConfig.js` |
|---|---|---|
| Physical hosts | `4` (`Host-1` to `Host-4`) | `PHYSICAL_HOSTS = 4` |
| Physical cores per host | `16` cores | `CORES_PER_HOST = 16` |
| RAM per host | `32` GB (never overcommitted) | `RAM_GB_PER_HOST = 32` |
| CPU overcommit | `1.5` (`24` vCPU per host) | `CPU_OVERCOMMIT_RATIO = 1.5`, `VCPU_PER_HOST = 24` |
| Default placement policy | `best-fit` (admin can switch to `first-fit`) | `DEFAULT_PLACEMENT_POLICY = 'best-fit'` |
| Billing rate | `₹3` per vCPU-hour and `₹0.50` per GB-hour RAM | `BILLING_RATES` |
| OS image catalogue | `6` images (minimum 4 required) | `OS_IMAGES` |

---

## 3. Technical Architecture

![NimbusLab Architecture Diagram](docs/architecture-diagram.png)

*(Vector source: [`docs/architecture-diagram.svg`](docs/architecture-diagram.svg))*

| Layer | Technology & Hosting | Service Model | Why this model & service |
|---|---|---|---|
| **Frontend (UI)** | React 18 + Vite SPA deployed on **Vercel Hobby** | **PaaS** (Managed frontend hosting + CDN) | Zero server management, global HTTPS CDN, automatic GitHub deploys, free hobby tier with no card. |
| **Backend (API)** | Node.js + Express stateless REST API on **Render Free** | **PaaS** (Managed web runtime) | Runs our Express API cleanly with automatic builds from GitHub, sets `RENDER_GIT_COMMIT` for `/health`, free 750 hrs/month. |
| **Database** | Serverless PostgreSQL on **Neon Free** (compatible with Supabase Free) | **PaaS / DBaaS** (Managed relational database) | Persistent ACID storage for hosts, VMs, users, tenants, `vm_events`, autoscaling groups, and `host_metrics`; survives every redeploy and restart. |
| **Object Storage** | Not needed | N/A | All state is structured relational data; no user binary uploads required. |
| **Source Code / CI-CD** | **GitHub** (public repository) | **SaaS** | Version control, steady commit history, and webhook-triggered redeploys to Vercel and Render. |
| **Optional AI Sizing** | **Hugging Face Inference Router API** *(with built-in heuristic fallback)* | **SaaS / AI API** | Converts plain-English lab requests into `{ name, vcpu, ramGb, osImage }` without requiring a credit card. |

**Key Cloud Concepts Demonstrated (Units 1–3):**
- **Virtualization & Hypervisor:** Simulated host pool overcommits CPU `1.5×` (`16` physical cores → `24` vCPU) while strictly refusing to overcommit RAM (`32` GB).
- **Resource Pooling:** 4 physical hosts pooled into `96` vCPU and `128` GB RAM scheduled via **Best-Fit** or **First-Fit**.
- **Multi-Tenancy & Isolation:** JWT-authenticated tenants only access their own VMs and bills (`403 Forbidden` on cross-tenant access); Admin sees the full cluster.
- **Measured Service:** Billing is computed strictly by pairing `CREATED`/`STARTED` and `STOPPED`/`TERMINATED` intervals from `vm_events` — never `now - created_at`.
- **Elasticity:** Auto-scaling groups launch new VMs from a template when average CPU exceeds the configured threshold; cluster consolidation packs VMs onto fewer hosts and powers off empty hosts to save energy.

---

## 4. Proof of Zero Cost

| Service | Plan Used | Free-Tier Limits | Card Required? |
|---|---|---|---|
| **Vercel** | Hobby | ~100 GB bandwidth/mo, 100k function calls/mo | **No** |
| **Render** | Free Web Service | 750 instance hours/mo (sleeps after 15 min idle) | **No** |
| **Neon** | Free Postgres | 1 GB storage, 100 compute-hours, no expiry | **No** |
| **GitHub** | Free Public Repo | Unlimited public repositories & commits | **No** |
| **Hugging Face** *(optional)* | Free Inference Token | Serverless rate-limited free inference | **No** |

**Zero-cost confirmation:** No credit or debit card was entered on any platform, and no paid plan or pay-as-you-go upgrade was started.

---

## 5. Scaling to 800 Users

If all **800 students** open NimbusLab and request VMs at the exact same moment:

1. **What fails first:**
   - **Render Free single instance (512 MB RAM / cold start):** If sleeping, the first wave waits ~60s to wake up; high concurrent bcrypt logins (`10` salt rounds) and Express requests saturate the single CPU thread and increase latency/5xx errors.
   - **PostgreSQL connection limit & write contention:** Opening direct connections per request exhausts Neon's connection pooler, and concurrent `POST /api/vms` transactions competing to update the same 4 simulated hosts cause lock contention / placement races.
   - **Simulated cluster capacity:** 800 VMs cannot physically fit on 4 hosts (`96` vCPU / `128` GB RAM), so later VM requests will legitimately receive `409 Conflict` rejections.
2. **How elasticity handles it:**
   - **Frontend:** Vercel's global CDN serves static React assets effortlessly to 800+ concurrent browsers via edge caching.
   - **Backend (Horizontal Scaling):** Run stateless API replicas behind a load balancer (auto-scaling instances based on CPU/request rate) or move routes to **serverless functions** (scale-to-zero + instant burst concurrency). Because NimbusLab stores **zero session/VM state in RAM**, any replica can serve any request.
   - **Database:** Enable **PgBouncer connection pooling** (Neon's `-pooler` endpoint), add indexes on `vms(tenant_id, status)` and `vm_events(vm_id, created_at)` (already included in `schema.sql`), and use row-level transactional locking (`BEGIN/COMMIT` with retry) for atomic placement.
   - **Virtual Pool Elasticity:** Queue excess placement requests or auto-provision additional simulated host nodes dynamically.

---

## 6. Setup and API

### Run Locally

```bash
# 1. Clone repo
git clone https://github.com/RAJPOOTmukul28/nimbuslab.git
cd nimbuslab

# 2. Backend setup
cd backend
cp .env.example .env      # Add your Neon/Supabase DATABASE_URL and JWT_SECRET
npm install
npm test                  # Runs 12 automated tests (placement, isolation, billing, bonuses)
npm run dev               # Starts Express API on http://localhost:4000

# 3. Frontend setup (in a second terminal)
cd ../frontend
cp .env.example .env      # Optional locally; Vite proxies /api & /health to :4000
npm install
npm run dev               # Starts React console on http://localhost:5173
```

### Environment Variables (from `.env.example` — no secrets in repo)

- **Backend (`backend/.env.example`):** `PORT`, `NODE_ENV`, `DATABASE_URL`, `DB_SSL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN`, `ROLL_NO`, `GIT_COMMIT`, `HF_API_KEY` *(optional)*, `HF_MODEL` *(optional)*
- **Frontend (`frontend/.env.example`):** `VITE_API_URL`

### Demo Login Credentials (Seeded Idempotently)

| Role | Email | Password | Scope |
|---|---|---|---|
| **Admin** | `admin@nimbuslab.edu` | `admin123` | Sees all hosts, tenants, VMs, migrations, consolidation & policy toggle |
| **Tenant** | `cselaba@nimbuslab.edu` | `tenant123` | Isolated view of `CSE Lab A` VMs & bill only |
| **Tenant** | `aiml1@nimbuslab.edu` | `tenant123` | Isolated view of `AIML Project Group 1` VMs & bill only |

### REST API Reference

| Method & Endpoint | Auth | Description |
|---|---|---|
| `GET /health` | Public | Returns `{ "roll_no", "problem": 1, "commit", "status", "db" }` |
| `POST /api/auth/login` | Public | Authenticate user & receive JWT |
| `POST /api/auth/register` | Public | Self-service new tenant signup |
| `GET /api/auth/me` | JWT | Current logged-in user profile |
| `GET /api/config` | JWT | Page 1 parameters, OS catalogue, active placement policy |
| `PATCH /api/config/placement` | Admin | Switch placement policy (`best-fit` / `first-fit`) |
| `GET /api/hosts` | JWT | Physical/virtual capacities, live used/free resources & power state |
| `POST /api/hosts/consolidate` | Admin | **Bonus:** FFD VM consolidation, power off empty hosts & energy saved |
| `GET /api/vms` | JWT | List VMs (Admin: all; Tenant: own only) with live event-log cost |
| `POST /api/vms` | JWT | Create & place VM; returns `409` with exact reason if no host fits |
| `GET /api/vms/:id` | JWT | VM details, billing breakdown & event history |
| `PATCH /api/vms/:id` | JWT | Lifecycle action: `{ action: "start" \| "stop" \| "terminate" \| "migrate", targetHostId? }` |
| `GET /api/tenants` | JWT | List tenants (Admin: all; Tenant: own only) |
| `GET /api/tenants/:id/bill` | JWT | Itemized tenant bill calculated strictly from `vm_events` (`403` cross-tenant) |
| `GET /api/events` | JWT | Chronological audit log (Admin: all; Tenant: own VM events) |
| `GET /api/autoscaling` | JWT | List auto-scaling groups |
| `POST /api/autoscaling` | JWT | Create an auto-scaling group |
| `POST /api/autoscaling/:id/evaluate` | JWT | **Bonus:** Evaluate simulated avg CPU vs threshold & scale out from template |
| `GET /api/metrics/heatmap` | JWT | **Bonus:** Host CPU & RAM utilisation matrix over time |
| `POST /api/metrics/snapshot` | Admin | Capture a live utilisation snapshot |
| `POST /api/ai/recommend` | JWT | **Optional AI Bonus:** Convert plain-English request to VM size & OS image |

---

## 7. Important Links

- **Live Demo (Frontend):** `https://YOUR-APP.vercel.app`
- **Backend `/health`:** `https://YOUR-API.onrender.com/health`
- **Public GitHub Repository:** https://github.com/RAJPOOTmukul28/nimbuslab
- **Demo Video (2–3 min):** `https://youtu.be/YOUR_VIDEO_ID`

---

## 8. Declaration

I confirm that this submission is my own individual work completed within the 48-hour hackathon window, and I can explain every file and feature during the viva.

- **AI tools used and what for:** Antigravity (Google DeepMind) was used to accelerate scaffolding, backend/frontend boilerplate, test cases, and documentation drafting. I reviewed, ran, tested, deployed, and understand all code and cloud architecture decisions.
