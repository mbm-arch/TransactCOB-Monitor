# COB operational runbook

## Purpose

- Provide an end-to-end COB operations guide.
- Standardize actions before, during, during failures, and after close.

## When to use it

- Use it during production operations.
- Use it when a clear validation and escalation sequence is required.

## Key knowledge

- The runbook should cover Pre-COB, start, monitoring, incidents, close, and post-COB.
- Each action should have progress criteria, minimum evidence, and escalation point.

## Operational validations

- Before: users, authorizations, interfaces, errors, locks, date, services, and agents.
- Start: confirm start, current run, initial stage, and required services.
- During: monitor stage, active job, errors, services, logs, and timings.
- Stopped: identify first point without progress, dependency, error, or saturated resource.
- After: bank date, jobs, services, reports, accounting, residual errors, and online.

## Diagnosis

- If COB stops: check JOB.LIST, TSA.STATUS, EB.EOD.ERROR, and logs.
- If a job fails: classify error, correct cause, validate impact, and decide approved action.
- If a service fails: check configuration, agents, resources, and dependency.
- If COB is slow: analyze top jobs, stages, services, volume, and historical comparison.

## Recommendations

- Keep a log with time, symptom, validation, decision, and responsible party.
- Define escalation criteria by time, impact, severity, and risk.
- Preserve minimum data: COB date, company, stage, job, service, error, logs, timings, and previous action.

## Expected answers

- Numbered steps to operate or diagnose.
- Successful close criteria.
- Escalation criteria.

## Limits

- Does not replace internal controls, functional approval, or change control.
- This must be validated against the actual environment configuration.
