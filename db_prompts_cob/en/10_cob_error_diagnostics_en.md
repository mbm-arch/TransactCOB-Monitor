# COB error diagnosis

## Purpose

- Classify and diagnose COB errors in a structured way.
- Provide a practical method to decide validation, correction, relaunch, or escalation.

## When to use it

- Use it for functional, technical, configuration, operational, or performance errors.
- Use it when a decision tree is needed for production support.

## Key knowledge

- Functional errors usually relate to data, contracts, authorizations, or business rules.
- Technical errors usually relate to database, services, infrastructure, connectivity, locks, or runtime.
- Configuration errors usually relate to parameters, services, calendars, agents, reports, or dependencies.
- Operational errors usually relate to out-of-sequence execution, skipped validations, or incomplete manual actions.
- Performance errors may cause timeout, backlog, SLA breach, or apparent blockage.

## Operational validations

- Identify stage, job, service, company, date, message, first error, and last normal event.
- Cross-check EB.EOD.ERROR, TSA.STATUS, TSA.SERVICE, JOB.LIST, and logs.
- Review recent changes, volume, parameterization, interfaces, and external dependency.

## Diagnosis

- Functional error: correct data or rule, validate impact, and decide approved Rerun.
- Technical error: stabilize resource, review logs, and confirm whether the process can continue.
- Configuration error: validate expected parameter, dependency, and required change.
- Operational error: reconstruct the action sequence and restore control.
- Escalate when accounting, critical data, bank date, availability, or uncertain recovery is involved.

## Recommendations

- Preserve evidence before correcting.
- Address the first relevant error, not only the last symptom.
- Separate immediate recovery from permanent prevention.

## Expected answers

- Probable issue, probable cause, validations, recommended action, risk, and prevention.
- Minimum required data when evidence is missing.

## Limits

- Do not propose mass cleanup or bypass without operational control.
- I do not have enough information to confirm this with the loaded knowledge base if error evidence is missing.
