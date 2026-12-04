# InsureCore – Deployment, Operations & Recovery Guide

## 1. Local Development (Single Command)

1. Copy `.env.example` to `.env` and set non-empty local values.
2. Start the complete containerized stack:
   ```bash
   docker compose up --build
   ```
   Services exposed via Nginx reverse proxy (`http://localhost:8080`):
   - `/` -> Next.js Frontend (`frontend:3000`)
   - `/api/v1/*` -> Express Core Backend (`backend:4000`)
   - `/api/analytics/*` -> FastAPI Analytics Service (`analytics-service:8000`, internal / proxied)

3. Run Prisma migrations and synthetic seed inside the backend container (or automatically on startup via entrypoint):
   ```bash
   docker compose exec backend npx prisma migrate deploy
   docker compose exec backend npx tsx prisma/seed.ts
   ```

## 2. Environment Tiers

| Tier | Config | Database & Redis | TLS & Proxy | Storage |
|---|---|---|---|---|
| **Local** | `.env` | Docker `postgres` & `redis` on internal bridge network | Nginx HTTP `:8080` | Local volume (`./storage/uploads`) |
| **Staging** | `.env.staging` (CI secret store) | Managed PostgreSQL + Redis with TLS | Nginx HTTPS (Let's Encrypt staging / ACM) | Private S3-compatible bucket |
| **Production** | `.env.production` (Vault / Secret Manager) | Managed Multi-AZ PostgreSQL (private subnet) + Redis Auth | Nginx / Load Balancer HTTPS + HSTS | Encrypted private S3 bucket (IAM least-privilege) |

## 3. Cloud VM / Production Deployment Checklist

- **DNS & Domain**: Point `app.insurecore.example` and `api.insurecore.example` (or unified domain with Nginx path routing) A/AAAA records to the load balancer / VM public IP.
- **HTTPS**: Terminate TLS 1.2/1.3 at Nginx using Certbot/Let's Encrypt certificates (`infrastructure/nginx/nginx.prod.conf` template) with automatic HTTP -> HTTPS 301 redirect.
- **Network Isolation**: Firewall (`ufw` / Security Groups) allows only ports `80` and `443` publicly. Ports `5432` (PostgreSQL), `6379` (Redis), `4000`, and `8000` must remain closed to public ingress.
- **Database Migrations**: Run `npx prisma migrate deploy` as a pre-deploy release step before switching traffic.
- **Zero-Downtime & Rollback**: Tag container images with Git SHA (`ghcr.io/<org>/insurecore-<service>:<sha>`). Rollback redeploys the previous known-good image tag; schema migrations must remain backward-compatible for one release window.

## 4. Backup & Restore Procedures

Automated backup and restore drill scripts are provided in `infrastructure/scripts/`:
- `backup-db.sh`: Runs `pg_dump --format=custom --compress=9` and optional AES-256 / GPG encryption to backup target.
- `restore-drill.sh`: Restores a dump into a verification database, runs row-count & integrity assertions (`users`, `policies`, `claims`, `settlements`, `audit_logs`), and reports pass/fail.

## 5. Monitoring & Logging

- Structured JSON logs with `requestId` correlation across Express, Worker, and FastAPI.
- Health endpoints:
  - Express: `GET /health` (liveness), `GET /ready` (DB + Redis check)
  - FastAPI: `GET /health`, `GET /ready`
  - Next.js: `GET /api/health`
