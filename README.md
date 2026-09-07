# COB Monitor AI

Operational console for Temenos Transact Close of Business monitoring, JT/RT validation, guided automation, and local AI-assisted post-COB analysis.

This project is a free open source beta intended for DEV, test, lab, and sandbox environments. It helps operations, support, and technical teams monitor COB health, inspect operational evidence, execute controlled support actions, and analyze historical JT/RT data without placing Transact credentials in the browser.

## Free Edition Scope And Risk Notice

- Use this free edition only in DEV/test/lab/sandbox environments unless your own team has performed a full security and operational review.
- Do not treat this repository as a production-ready banking monitor.
- Production monitors, customer-specific controls, release-specific adapters, deployment hardening, RBAC, enterprise audit, and runbooks are separate custom delivery work.
- You use this software under your own criteria and risk. The MIT License also provides the software "AS IS", without warranty.
- TAFJEE, DBTools, OFS, and IRF actions run according to the permissions and behavior configured in your own Transact/TAFJEE environment. This project does not change that security model.

## What It Does

- Monitors COB status and COB stage progress through backend proxy routes.
- Reads operational dates, company catalogs, EB.EOD.ERROR records, NAU records, TSA service status, and agent status.
- Executes selected operational actions with confirmation and audit logging.
- Provides a visual Flow / Automation workspace where GET steps auto-run when their dependencies are available, while PUT/POST/DELETE actions run only through Play.
- Validates JT/RT CSV exports and stores normalized history in SQLite.
- Uses LM Studio as the only supported LLM runtime in this free edition, through its local OpenAI-compatible API, for COB guidance and SQL-assisted historical analysis.
- Resolves the latest available IRF API version from `/meta/apis` instead of hardcoding endpoint versions.

## Current Modules

### COB Execution

The execution console focuses on live operational checks and controlled actions:

- COB status and stage status.
- DATES by company.
- EB.EOD.ERROR query and resolution.
- NAU review and OFS processing.
- TSA.SERVICE status and START/STOP/AUTO operations.
- Agent status through a configured OFS enquiry.
- START.TSM through TAFJEE Execute when allowed by deployment mode.
- DBTools preset execution for controlled administrative cleanup.
- Health / connectivity checks.
- Local audit timeline.

### JT/RT Validation

The JT/RT validation module ingests and analyzes post-COB execution files:

- `JT*.csv` job timing files.
- `RT*.csv` report timing files.
- SQLite persistence for runs, jobs, reports, logs, source payloads, chat conversations, and SQL audit.
- Filters by business date, company, batch/service, job, report, and source type.
- Duration summaries, top jobs, top reports, charts, and chatbot-assisted analysis.

Deleting files from `data/post-cob/raw` does not delete SQLite history. Historical data remains in `POST_COB_SQLITE_PATH` until a purge or database reset process is implemented.

### Flow / Automation

The flow workspace is designed as a guided operational runbook:

- Nodes are added with automatic dependency linking.
- GET nodes execute automatically when placed or when their dependency values change.
- Mutation nodes run only through Play and require confirmation.
- Workload profile updates depend on the workload profile obtained from TSA.SERVICE.
- Workload profile catalog data is used as a validation/reference source, not as the runtime result of the profile detail GET.
- Deployment mode is resolved before company/service-dependent operations so standalone/cloud branches can be handled correctly.

## Architecture

- Next.js 14 App Router with TypeScript.
- React Query for client-side data fetching and polling.
- Tailwind CSS and local shadcn-style UI primitives.
- Server-side proxy routes under `app/api/*`.
- Zod validation for route inputs and environment parsing.
- SQLite through `better-sqlite3` for JT/RT history and chat audit.
- File-backed local audit log in `data/audit-log.json`.
- Backend cache files for Transact catalogs in `data/*.json`.
- Local LM Studio integration through its OpenAI-compatible HTTP API.

The browser never calls Transact directly. IRF, TAFJ/OFS, TAFJEE Execute, and DBTools calls go through server-side routes.

## Requirements

- Node.js 18.17 or newer.
- npm.
- Windows PowerShell for the included one-click scripts. The `.cmd` launchers are Windows-only.
- Access to the relevant IRF and TAFJ/TAFJEE endpoints for real mode.
- LM Studio with the configured local model if chatbot features are used.

## Setup

### Windows One-Click Scripts

Use these scripts from the repository root:

- `Start monitor.cmd`
- `Stop monitor.cmd`

These `.cmd` launchers only work on Windows. They call the PowerShell scripts under `scripts/` and use Windows-specific behavior such as `winget` and hidden background process startup. On Linux or macOS, use the manual npm commands below, or create a separate shell script for that platform.

`Start monitor.cmd` runs `scripts/start-monitor.ps1`. It:

- Installs Node.js LTS through `winget` only when Node/npm are missing.
- On first run, launches an initial configuration wizard when `.env.local` does not exist.
- The wizard creates `.env.local` from `.env.example`, asks for `AUTH_MODE`, `IRF_BASE_URL`, `TAFJ_BASE_URL`, `BASIC_USER`, `BASIC_PASS`, `TAFJ_USER`, `TAFJ_PASS`, `DBTOOLS_USER`, and `DBTOOLS_PASS`, runs informational HTTP checks for the two base URLs, then stops.
- After the first-run wizard, create the required VERSION and ENQUIRY records through TSS/OFS before running `Start monitor.cmd` again.
- Refuses to start while `.env.local` still matches `.env.example` or while required startup values are missing.
- Installs dependencies only when `node_modules` or the Next CLI are missing.
- Uses `npm ci` when `package-lock.json` exists.
- Builds only when `.next/BUILD_ID` is missing.
- Starts the monitor on port `3000`.

This behavior is convenient for DEV/test operator machines. The free edition intentionally favors easy local startup over production deployment discipline.

Startup exposure options:

```powershell
.\scripts\start-monitor.ps1
.\scripts\start-monitor.ps1 -BindAddress 127.0.0.1
.\scripts\start-monitor.ps1 -Network
.\scripts\start-monitor.ps1 -BindAddress 0.0.0.0
.\scripts\start-monitor.ps1 -ForceBuild
```

`127.0.0.1` is the recommended default. `0.0.0.0` exposes the monitor to the network interface and should only be used in controlled DEV/test networks at your own risk.

During the first-run wizard, URL checks are informational. A message such as `validation false` means the URL did not respond at that moment, but the `.env.local` file is still created so you can correct or validate it manually.

### Required TSS/OFS Enquiry Setup

New DEV/test environments may not already contain the local VERSION and ENQUIRY records used by the monitor. The startup script does not create them automatically. Before running `Start monitor.cmd` again after the first-run wizard, create the records through TSS/OFS with a user authorized to maintain VERSION and ENQUIRY records.

Use the Transact/OFS user and password that you configured as `TAFJ_USER` and `TAFJ_PASS`. In the examples below, replace `<OFS_USER>/<OFS_PASSWORD>` with those credentials before execution.

Create the VERSION used to maintain ENQUIRY records first:

```text
<req>VERSION,DS/I/PROCESS,<OFS_USER>/<OFS_PASSWORD>,ENQUIRY?MB.OFS.AUTH1,RECORDS.PER.PAGE=1,FIELDS.PER.LINE=1,NO.OF.AUTH=0,GTS.CONTROL=1,EXC.INC.RTN=YES</req>
```

Then create the five monitor enquiries:

```text
<req>ENQUIRY,MB.OFS.AUTH/I/PROCESS,<OFS_USER>/<OFS_PASSWORD>,LOCAL.AGENT.STATUS,PAGE.SIZE=4?19,FILE.NAME=TSA.STATUS,FIXED.SELECTION:1:1=CURRENT.SERVICE NE NULL OLTP,FIXED.SORT:1:1=CURRENT.SERVICE,FIELD.NAME:1:1=@ID,FIELD.NAME:2:1=SERVER,FIELD.NAME:3:1=CURRENT.SERVICE,FIELD.NAME:4:1=LAST.MESSAGE,FIELD.NAME:5:1=COMO.NAME,FIELD.NAME:6:1=LAST.CONTACT,OPERATION:1:1=@ID,OPERATION:2:1=SERVER,OPERATION:3:1=CURRENT.SERVICE,OPERATION:4:1=LAST.MESSAGE,OPERATION:5:1=COMO.NAME,OPERATION:6:1=LAST.CONTACT,COLUMN:1:1=5,COLUMN:2:1=20,COLUMN:3:1=60,COLUMN:4:1=190,COLUMN:5:1=230,COLUMN:6:1=250,LENGTH.MASK:1:1=4R,LENGTH.MASK:2:1=20L,LENGTH.MASK:3:1=20L,LENGTH.MASK:4:1=30L,LENGTH.MASK:5:1=20L,LENGTH.MASK:6:1=12L,FIELD.LBL:1:1=id Agent,FIELD.LBL:2:1=name Pod Autoscale,FIELD.LBL:3:1=current Service,FIELD.LBL:4:1=last Message,FIELD.LBL:5:1=como Log,FIELD.LBL:6:1=last Contact,ATTRIBS:1:1=HIDDEN,SINGLE.MULTI:1:1=S,SINGLE.MULTI:2:1=S,SINGLE.MULTI:3:1=S,SINGLE.MULTI:4:1=S,SINGLE.MULTI:5:1=S,SINGLE.MULTI:6:1=S,ATTRIBUTES=NO.SELECTION</req>

<req>ENQUIRY,MB.OFS.AUTH/I/PROCESS,<OFS_USER>/<OFS_PASSWORD>,LOCAL.TSA.SERVICE,PAGE.SIZE=4?20,FILE.NAME=TSA.SERVICE,FIELD.NAME:1:1=@ID,OPERATION:1:1=@ID,COLUMN:1:1=1,LENGTH.MASK:1:1=50L,FIELD.LBL:1:1=tsaServiceId,SINGLE.MULTI:1:1=S</req>

<req>ENQUIRY,MB.OFS.AUTH/I/PROCESS,<OFS_USER>/<OFS_PASSWORD>,LOCAL.SPF.MODE,PAGE.SIZE=4?20,FILE.NAME=SPF,FIELD.NAME:1:1=DEPLOYMENT.MODE,FIELD.NAME:2:1=SYS.ID,FIELD.NAME:3:1=TSA.DEP,OPERATION:1:1=DEPLOYMENT.MODE,OPERATION:2:1=|SYSTEM|,OPERATION:3:1=F SYS.ID,COLUMN:1:1=1,COLUMN:3:1=2,LENGTH.MASK:1:1=5L,CONVERSION:3:1=L TSA.PARAMETER?DYNAMIC.PROVISIONING,FIELD.LBL:1:1=deploymentMode,FIELD.LBL:3:1=tsaDynamic,SINGLE.MULTI:1:1=S</req>

<req>ENQUIRY,MB.OFS.AUTH/I/PROCESS,<OFS_USER>/<OFS_PASSWORD>,LOCAL.UNAUTH.RECORDS,PAGE.SIZE=4?20,FILE.NAME=AA.ARRANGEMENT.ACTIVITY$NAU,FIELD.NAME:1:1=ARRANGEMENT,FIELD.NAME:2:1=INPUTTER,FIELD.NAME:3:1=DATE.TIME,FIELD.NAME:4:1=C20,FIELD.NAME:5:1=FECHA,FIELD.NAME:6:1=@ID,FIELD.NAME:7:1=ACTIVITY,FIELD.NAME:8:1=RECORD.STATUS,FIELD.NAME:9:1=F.MASTER,OPERATION:1:1=ARRANGEMENT,OPERATION:2:1=INPUTTER,OPERATION:3:1=DATE.TIME,OPERATION:4:1=|20|,OPERATION:5:1=CALC C20 : DATE.TIME,OPERATION:6:1=@ID,OPERATION:7:1=ACTIVITY,OPERATION:8:1=RECORD.STATUS,OPERATION:9:1=INPUTTER,COLUMN:1:1=10,COLUMN:2:1=20,COLUMN:5:1=30,COLUMN:6:1=40,COLUMN:7:1=50,COLUMN:8:1=60,COLUMN:9:1=70,LENGTH.MASK:1:1=60L,LENGTH.MASK:2:1=100L,LENGTH.MASK:3:1=15R,LENGTH.MASK:6:1=20L,LENGTH.MASK:7:1=20L,LENGTH.MASK:8:1=25L,LENGTH.MASK:9:1=50L,CONVERSION:2:1=F '_'?2?1,CONVERSION:3:1=EXTRACT 1?6,TYPE:5:1=DATE,SINGLE.MULTI:1:1=S,SINGLE.MULTI:2:1=M,SINGLE.MULTI:3:1=M,SINGLE.MULTI:6:1=S,SINGLE.MULTI:7:1=M,SINGLE.MULTI:8:1=S,NXT.DESC:2:1=Delete Record</req>

<req>ENQUIRY,MB.OFS.AUTH/I/PROCESS,<OFS_USER>/<OFS_PASSWORD>,LOCAL.TSA.WORKLOAD.PROFILE,PAGE.SIZE=4?20,FILE.NAME=TSA.WORKLOAD.PROFILE,FIELD.NAME:1:1=@ID,OPERATION:1:1=@ID,COLUMN:1:1=1,LENGTH.MASK:1:1=50L,FIELD.LBL:1:1=tsaWorkloadId,SINGLE.MULTI:1:1=S</req>
```

If your `.env.local` uses different enquiry names, create the records with those names instead of the default `LOCAL.*` names. After the records exist, validate `.env.local` and run `Start monitor.cmd` again.

### Manual Local Setup

```bash
npm ci
cp .env.example .env.local
npm run dev
```

For a production-style local run:

```bash
npm ci
npm run build
npm start
```

## Configuration

You can let `Start monitor.cmd` create `.env.local` through the first-run wizard, or copy `.env.example` to `.env.local` manually and configure the values for your environment. The wizard does not start the monitor after creating the file; review `.env.local`, then run `Start monitor.cmd` again.

Important groups:

- Runtime and Transact connectivity: `IRF_BASE_URL`, `TAFJ_BASE_URL`, `AUTH_MODE`.
- Credentials: `BASIC_USER`, `BASIC_PASS`, `TAFJ_USER`, `TAFJ_PASS`.
- OFS enquiries: `AGENT_STATUS_ENQUIRY`, `TSA_SERVICE_CATALOG_ENQUIRY`, `TSA_WORKLOAD_CATALOG_ENQUIRY`, `SPF_MODE_ENQUIRY`, `UNAUTH_RECORDS_ENQUIRY`.
- TAFJEE dashboard paths: `TAFJEE_EXECUTE_DASHBOARD_PATH`, `TAFJEE_DBTOOLS_DASHBOARD_PATH`.
- DBTools: `DBTOOLS_AUTH_MODE`, `DBTOOLS_USER`, `DBTOOLS_PASS`.
- JT/RT storage: `POST_COB_SQLITE_PATH`, `POST_COB_RAW_DIR`, `POST_COB_MAX_UPLOAD_MB`, `POST_COB_DB_PROMPTS_DIR`.
- LLM: `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_SQL_MODEL`, `LLM_CHAT_MODEL`, `LLM_EMBEDDING_MODEL`, `LLM_TIMEOUT_MS`.
- Diagnostics: `DEMO_MODE`, `NEXT_PUBLIC_SHOW_TRACE`.

Keep `.env.local`, runtime logs, SQLite databases, and raw operational files out of source control.

## LLM Setup

The supported LLM setup for this free edition is LM Studio with its local OpenAI-compatible server:

- Base URL: `http://127.0.0.1:1234/v1`
- Validated SQL/chat model: `qwen2.5-coder-7b-instruct`
- Only `qwen2.5-coder-7b-instruct` has been validated for this free edition. Other LM Studio chat models may be configurable, but they are outside the tested scope and may require prompt, timeout, or output-format adjustments.
- Timeout example: `120000`

The assistant uses two kinds of context:

- SQLite data generated from JT/RT ingestion for historical analysis.
- Markdown prompt documents under `POST_COB_DB_PROMPTS_DIR` for COB concepts, runbooks, and operator guidance.

Prompt files are reference material. Do not copy proprietary vendor documentation into the repository unless you have the right to distribute it.

## Internal API Surface

Read-oriented routes:

- `GET /api/health`
- `GET /api/catalogs`
- `GET /api/cob/status`
- `GET /api/dates/[companyId]`
- `GET /api/errors`
- `GET /api/errors/[errorDetailId]`
- `GET /api/nau`
- `GET /api/agent-status`
- `GET /api/tsa/status`
- `GET /api/tsa/work-profile`
- `GET /api/post-cob/summary`
- `GET /api/post-cob/runs`
- `GET /api/post-cob/runs/[runId]`
- `GET /api/post-cob/jobs`
- `GET /api/post-cob/reports`
- `GET /api/post-cob/logs`
- `GET /api/chatbot/status`
- `GET /api/chatbot/conversations`
- `GET /api/chatbot/conversations/[conversationId]`
- `GET /api/audit`

Mutation routes:

- `POST /api/errors/resolve`
- `POST /api/nau/process`
- `POST /api/tsa/operate`
- `PUT /api/tsa/work-profile`
- `POST /api/tafjee/execute`
- `POST /api/dbtools/execute`
- `POST /api/post-cob/ingest`
- `POST /api/post-cob/upload`
- `POST /api/chatbot/ask`
- `DELETE /api/chatbot/conversations/[conversationId]`

Treat mutation routes as privileged operations. UI confirmation is not enough for shared environments; enforce authentication and authorization at the server or reverse-proxy layer before production use.

## Endpoint Versioning

IRF routes are resolved from:

```text
/irf-provider-container/api/v1.0.0/meta/apis
```

The resolver matches each known logical operation and uses the highest available semantic version found for that endpoint. This avoids pinning every route to a fixed API version. The health panel reports availability and selected version status for known operations.

## Data Storage

Runtime data is stored locally by default:

- `data/cob-monitor.sqlite`: normalized JT/RT history, raw payload hashes, chat history, and SQL audit.
- `data/audit-log.json`: local operational audit log.
- `data/company-catalog.json`: cached company catalog fallback.
- `data/service-catalog.json`: cached TSA.SERVICE catalog fallback.
- `data/workload-profile-catalog.json`: cached TSA.WORKLOAD.PROFILE catalog fallback.
- `data/post-cob/raw`: uploaded or discovered JT/RT CSV files.
- `run/`: local monitor PID and stdout/stderr logs.

For production, move these concerns to managed storage, enforce retention, and define backup/purge procedures.

## Security Notes

Current beta controls:

- Server-side proxy prevents browser-side storage of Transact credentials.
- Zod validation exists on API inputs.
- Operational actions require confirmation from the UI.
- Audit entries are written for key changes.
- Sensitive values are redacted before audit storage.
- Technical traces are hidden unless `NEXT_PUBLIC_SHOW_TRACE=true`.

Not included in the free DEV/test edition:

- Add application authentication and role-based authorization.
- Restrict mutation routes by role, environment, company, and operation.
- Add CSRF protection or equivalent same-origin mutation controls.
- Add rate limits and bulk-operation limits.
- Sanitize upstream error payloads before returning them to the browser.
- Replace file-based audit storage with transactional append-only storage.
- Use TLS and private network routing.
- Avoid binding to public interfaces unless protected by a gateway or reverse proxy.
- Add security headers in Next.js or at the ingress layer.

## Quality Gates

```bash
npm run lint
npm run build
```

Current status from local validation:

- ESLint: no warnings or errors.
- Next production build: passing.

Dependency audit note: `npm audit --omit=dev` currently reports advisories for the installed Next.js/PostCSS chain, and the suggested automated fix jumps to Next 16, which is a breaking upgrade. The free DEV/test edition keeps the current Next 14 baseline for now; do not expose it as a production monitor without a separate dependency and security review.

## Free Edition Roadmap

1. Keep the default startup local-only with `127.0.0.1`.
2. Keep secrets, generated folders, raw COB data, SQLite databases, and runtime logs out of source control.
3. Improve build freshness detection for local scripts.
4. Add a purge/archive workflow for JT/RT historical data.
5. Keep strengthening redaction and trace gating for upstream payloads.
6. Add lint configuration and unused-code checks.
7. Add optional automated tests later if the project scope requires them.
8. Add adapters for additional DEV/test COB evidence sources only when redistribution rights and environment contracts are clear.

Production monitors, Kubernetes/OpenShift packaging, bank-specific security controls, enterprise audit, RBAC, and release-specific adapters are outside the free edition and should be handled as a separate requested monitor/custom delivery.

## License

This project is licensed under the MIT License. See `LICENSE`.

MIT is appropriate for this beta if the goal is broad adoption, easy internal reuse, commercial use, and contribution with minimal licensing friction. It does not protect trademarks, confidential customer configuration, or proprietary Temenos material. Keep proprietary documents, customer-specific adapters, credentials, and environment details outside this repository.

Temenos, Transact, TAFJ, TAFJEE, OFS, and related product names may be trademarks of their respective owners. This project is independent and is not endorsed by, affiliated with, or sponsored by Temenos unless explicitly stated by the rights holder.
