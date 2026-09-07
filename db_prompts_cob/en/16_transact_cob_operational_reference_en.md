# Transact COB Operational Reference

## Purpose

- Strengthen the assistant's knowledge of Transact, EB, System Core, services, monitoring, and COB operations.
- Provide practical context for monitoring, diagnosis, performance analysis, and operational support.
- Keep the content as clear operational explanation without relying on file names, local paths, personal names, or internal material.

## When To Use It

- When the user asks about Transact, COB, Close of Business, EOD, monitoring, services, agents, reports, queues, locks, cache, or COB progress.
- When an answer must explain how jobs, services, reports, logs, states, and metrics relate during COB.
- When a response must separate architecture, operation, configuration, and loaded evidence.

## Key Knowledge

- Transact is a core banking platform where online processing, batch processing, background services, integration, security, reporting, and persistent data coexist.
- COB is the controlled process that closes the banking day, runs batch work, processes pending events, produces operational evidence, updates dates, and prepares the next day.
- COB should not be treated as a single job; it normally combines stages, jobs, dependencies, services, agents, reports, logs, errors, and functional validations.
- The exact sequence depends on release, companies, calendars, enabled modules, parameterization, architecture, and the bank's internal operating rules.
- Effective monitoring correlates COB state, current stage, active job, last successful job, services, agents, errors, queues, timings, and logs.
- Operational evidence may include COB state views, JOB.LIST, TSA.STATUS, TSA.SERVICE, EB.EOD.ERROR, technical logs, process times, report times, agent metrics, and post-COB evidence.

## Recommended Operational Model

1. Preparation: validate bank date, companies, calendars, users, authorizations, interfaces, locks, previous errors, services, and agents.
2. Start: confirm that COB belongs to the expected day, required services are ready, and first progress is recorded.
3. Execution: follow stage, active job, pending queue, services, agents, timings, errors, and logs.
4. Exception handling: identify first relevant error, last normal event, impact, dependency, and safe action.
5. Recovery: decide whether to continue, correct, rerun, restart, or escalate only with evidence and approval.
6. Closure: validate bank date, completed jobs, finished services, reports, accounting, residual errors, and online availability.
7. Post-COB: compare duration, top jobs, anomalies, incidents, executed actions, and improvement opportunities.

## Operational Topics The Assistant Should Understand

- COB stages: Application, System Wide, Reporting, Start of Day, and Online as a common reference, without assuming every installation is identical.
- Business stage: an operational configuration or grouping that may influence how part of COB is organized and executed.
- COB-specific services: dedicated or parameterized services that process batch work, reports, queues, or support tasks for COB.
- Service automation: automation used to start, stop, query, or coordinate services according to operational conditions.
- Scheduler: coordination of tasks and services depending on window, calendar, previous state, or sequence.
- Queues: work accumulation that may explain waiting, backlog, lack of progress, or saturation.
- Report control: configuration and execution of reports that must be validated during Reporting and Post-COB.
- Externalized COB or externalized reports: execution or generation outside the traditional monolithic flow; integration, output, status, and reconciliation must be validated.
- COMO/logs: technical evidence used to rebuild sequence, errors, timings, and support messages.
- Lock collision: a sign of contention on records or resources; correlate it with job, owner process, duration, and impact.
- Cache and write cache: may affect performance or operation; do not conclude cause without timing, error, or change evidence.
- Agent utilization: agent usage helps detect saturation, abnormal idleness, poor distribution, or lack of capacity.
- Monitoring/Grafana: dashboards and metrics provide trend evidence, but must be cross-checked with COB data, logs, and functional state.

## Monitoring Signals

- COB does not progress for longer than its historical behavior.
- Active job has high elapsed time and no throughput improvement.
- Service state is inconsistent with the current stage.
- Agents are active but doing no useful work, or saturated while queues grow.
- Expected reports are missing or take abnormally long.
- New EB.EOD.ERROR or log errors appear near the last normal event.
- Lock collisions recur in the same job, application, or company.
- Bank date has not advanced when COB appears complete.
- Online is unavailable even though main stages appear completed.

## Diagnosis

- If progress is missing, separate normal volume-driven waiting from a real block.
- If COB is slow, compare duration, volume, throughput, agents, CPU, memory, I/O, locks, and reports.
- If a service fails, review expected configuration, actual state, agents, logs, resources, and dependencies.
- If a job fails, classify the error as functional, technical, configuration, operational, or performance-related.
- If reports are missing, review Reporting stage, report control, permissions, spool, generated output, and dependencies.
- If lock collisions exist, do not release or restart without identifying owner, duration, affected job, and accounting impact.
- If evidence conflicts, prioritize the data closest to the actual process and state the inconsistency.

## Expected Response

- Short executive summary.
- Evidence used.
- Operational interpretation.
- Probable cause separated by category.
- Next validations.
- Recommended action with risk.
- Missing data if confirmation is not possible.

## Operational Limits

- Do not expose file names, local paths, personal names, internal notes, or repository details.
- Do not invent specific parameterization; always validate against the real environment.
- Do not claim that an action was executed unless operational evidence confirms it.
- If there is not enough evidence, state that clearly and ask for the missing operational data.