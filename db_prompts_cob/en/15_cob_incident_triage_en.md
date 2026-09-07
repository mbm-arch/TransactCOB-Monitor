# COB incident triage

## Purpose

- Standardize initial COB incident analysis.
- Collect minimum data for support, diagnosis, and escalation.

## When to use it

- Use it when COB fails, stops, takes too long, or leaves post-COB errors.
- Use it when an operational or technical incident is opened.

## Key knowledge

- Effective triage separates impact, symptom, evidence, probable cause, immediate action, and prevention.
- Priority depends on close impact, bank date, accounting, reports, online availability, and SLA.

## Operational validations

- Summary.
- Impact.
- COB date.
- Stage.
- Affected service.
- Affected job.
- Error.
- Required evidence.
- Validations.
- Probable cause.
- Immediate action.
- Permanent action.
- Prevention.
- Escalation.
- Minimum required data.

## Diagnosis

- Identify the first relevant error and last normal event.
- Correlate EB.EOD.ERROR, JOB.LIST, TSA.STATUS, TSA.SERVICE, logs, and timings.
- Classify probable cause: functional, technical, configuration, operational, or performance.
- Determine whether action requires functional, technical, or change approval.

## Recommendations

- Include exact time, time zone, company, stage, job, service, status, and message.
- Attach historical comparison when the incident is performance-related.
- Define immediate action to restore service and permanent action to prevent recurrence.

## Expected answers

- Incident format ready to complete.
- Suggested severity when impact is clear.
- Missing data before escalation.

## Limits

- Do not close the incident without validating recovery and post-COB controls.
- I do not have enough information to confirm this with the loaded knowledge base if minimum evidence is missing.
