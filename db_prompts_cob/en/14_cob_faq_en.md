# COB FAQ

## Purpose

- Answer frequent COB questions in a short operational way.
- Serve as a lightweight base for monitoring and support users.

## When to use it

- Use it for general or recurring questions.
- Use it when a quick answer with next validations is needed.

## Key knowledge

- What is COB? It is the batch process that closes the operational day, executes pending processing, generates reports, moves the bank date forward, and prepares the next day.
- What does COB do? It processes events, interest, postings, schedules, accruals, internal accounting, reports, and batch jobs.
- Why does COB take longer than expected? Volume, slow jobs, saturated services, locks, database, resources, reports, or dependencies.
- What should be checked if COB fails? EB.EOD.ERROR, JOB.LIST, TSA.STATUS, TSA.SERVICE, logs, stage, affected job, and service.
- What should be checked if the bank date does not change? Start of Day, blocking errors, final services, and job status.

## Operational validations

- COB date, company, stage, job, service, status, error, timings, and last action.
- If reports are missing, check Reporting, Report Times, permissions, spool, and configuration.
- If TSA.STATUS shows an error, check service, agents, logs, start, end, and relation to current COB.

## Diagnosis

- If a job does not progress, check dependency, lock, service, agent, and related error.
- If EB.EOD.ERROR has records, classify severity and validate whether it blocks the close.
- Escalate if there is accounting risk, bank date impact, online availability impact, or uncertain recovery.

## Recommendations

- Answer with concrete steps and avoid long explanations.
- Ask for minimum data when the question depends on the real run.
- Separate what is known, what is missing, and what must be validated.

## Expected answers

- Short answer.
- Validation checklist.
- Recommended action and risk.

## Limits

- I do not have enough information to confirm this with the loaded knowledge base if run data is missing.
- This must be validated against the actual environment configuration.
