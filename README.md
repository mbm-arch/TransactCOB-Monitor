# TransactCOB

Web application for COB monitoring and operations (Temenos Transact) with a secure backend proxy in Next.js.

## Stack

- Next.js 14 (App Router) + TypeScript
- Tailwind CSS + shadcn-style UI components
- React Query (TanStack Query)
- Zod
- Local audit trail in `data/audit-log.json`
- Backend catalogs in `data/company-catalog.json` and `data/service-catalog.json`
- Tests with Vitest

## Open Source Beta + Optional Services

This repository is published as an open source beta.

- Open source beta model: `docs/OPEN_SOURCE_BETA.md`
- Deployment/customization services: `docs/DEPLOYMENT_AND_CUSTOM_SERVICES.md`
- Public notice: `NOTICE.md`
- Service request template: `.github/ISSUE_TEMPLATE/service-request-deployment-customization.md`

Optional value-added services can include:
- Assisted deployment process by environment
- Custom APIs and release-specific adapters
- Custom Enquiries and monitor extensions
- Version strategy and compatibility hardening

## Setup

### One-click start/stop (Windows)

If you copy the folder to another Windows machine, you can use:

- `Start monitor.cmd`: installs missing prerequisites, prepares `.env.local`, builds if needed, and starts the monitor.
- `Stop monitor.cmd`: stops the monitor using the saved PID.

Notes:

- The monitor starts at `http://localhost:3000`.
- Logs and PID are stored in `run/`.

### Quick option (Windows)

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup-windows.ps1 -InstallMissingTools
```

Useful options:

- `-RunDev`: finishes setup and starts `npm run dev`
- `-SkipNpmInstall`: skips dependency installation

1. Install dependencies:

```bash
npm install
```

2. Create environment file:

```bash
cp .env.example .env.local
```

3. Configure variables:

- `IRF_BASE_URL`
- `TAFJ_BASE_URL`
- `AUTH_MODE` (`basic` | `none`)
- `BASIC_USER` / `BASIC_PASS` (if needed)
- `TAFJ_USER` / `TAFJ_PASS`
- `TAFJEE_EXECUTE_DASHBOARD_PATH` (optional, default: `/TAFJEE/xhtml/execute/dashboard.xhtml`)
- `TAFJEE_DBTOOLS_DASHBOARD_PATH` (optional, default: `/TAFJEE/xhtml/dbtools/dashboard.xhtml`)
- `DBTOOLS_AUTH_MODE` (`basic` | `none`) (optional; if not set, it uses `AUTH_MODE`)
- `DBTOOLS_USER` / `DBTOOLS_PASS` (DBTools credentials; used in HTTP auth and DBTools form)
- `DEMO_MODE=true` to work without real connectivity

4. Run:

```bash
npm run dev
```

5. Build:

```bash
npm run build
npm start
```

## Implemented Flows

1. COB status + COB stages with progress detection (`percentage`, `Percentage`, `progressPercentage`, `ProgressPercentage`).
2. DATES by company, with `YYYY-MM-DD`/`YYYYMMDD` normalization.
3. EB.EOD.ERROR:
   - query by `companyId` + `businessClosureDate`
   - multi-select
   - update `dateResolved` replicating count in `fatalError[]`
4. NAU:
   - query unauthorized activities
   - process/delete via OFS
5. TSA:
   - START/STOP with confirmation
   - monitoring via `/status` + `/services/{serviceId}`
6. TAFJEE Execute servlet:
   - JSF POST to execute dashboard (fixed to `START.TSM`)
   - uses `TAFJ_BASE_URL` + `AUTH_MODE` (`basic` recommended)
7. DBTools:
   - JSF POST to DBTools dashboard with presets:
     - `CLEAR-FILE F.TSA.STATUS`
     - `CLEAR-FILE F.EB.EOD.ERROR`
     - `CLEAR-FILE F.BATCH.STATUS`
     - `CLEAR-FILE F.TSA.RUNNING.STATUS`
     - `CLEAR-FILE F.EB.ELASTIC.CLEANUP`
   - uses `TAFJ_BASE_URL` + `DBTOOLS_AUTH_MODE` (`basic` recommended)
8. Automatic cycle:
   - configurable polling (default 15s)
   - pause toggle
   - COB refresh after operational actions
9. Audit log timeline:
   - domain filters (`COB`, `ERRORS`, `NAU`, `TSA`, `HEALTH`)
   - JSON export
10. Health panel:
   - connectivity and latency checks for key endpoints

## Internal Proxy Endpoints

- `GET /api/cob/status`
- `GET /api/dates/[companyId]`
- `GET /api/errors?companyId=...&businessClosureDate=...`
- `GET /api/errors/[errorDetailId]`
- `PUT /api/errors/[errorDetailId]`
- `POST /api/errors/resolve`
- `GET /api/nau`
- `POST /api/nau/process`
- `GET /api/tsa/status?serviceId=...`
- `POST /api/tsa/operate`
- `POST /api/tafjee/execute`
- `POST /api/dbtools/execute`
- `GET /api/health`
- `GET /api/audit`
- `GET /api/catalogs`
- `PUT /api/catalogs`

## Security

- No secrets are exposed to the frontend.
- All external calls go through backend routes.
- Sensitive data is redacted in audit logs.
- Confirmation is required for operational actions, with reason in safe mode (default ON).

## License

MIT. See `LICENSE`.
