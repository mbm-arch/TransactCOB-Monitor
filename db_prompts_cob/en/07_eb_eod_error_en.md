# EB.EOD.ERROR

## Purpose

- Explain what EB.EOD.ERROR is and how to use it in COB diagnosis.
- Standardize analysis of functional, technical, and blocking errors.

## When to use it

- Use it when COB fails, does not progress, or completes with errors.
- Use it to interpret error records and decide action.

## Key knowledge

- EB.EOD.ERROR records errors related to EOD/COB processing.
- It may contain application, service, affected record, message, date, severity, or context depending on configuration.
- A record can be blocking or non-blocking depending on severity, stage, process, and operational policy.
- It must be correlated with JOB.LIST, TSA.STATUS, TSA.SERVICE, and logs.

## Operational validations

- COB date.
- Application or service.
- Affected record.
- Message.
- Severity.
- Whether it is blocking or non-blocking.
- Corrective action.

## Diagnosis

- Probable issue: error recorded during EOD/COB execution.
- Probable cause: invalid functional data, missing configuration, technical dependency, lock, failed service, or interrupted job.
- Validations: check related job, service, logs, affected record, and historical recurrence.
- Recommended action: correct root cause, validate impact, and run approved operational action.
- Risk if ignored: incomplete close, incorrect postings, missing reports, or online unavailability.
- Prevention: Pre-COB controls, recurring error monitoring, and cleanup of pending data.

## Recommendations

- Classify errors by severity and impact before acting.
- Do not clear or mark errors without understanding functional impact.
- Escalate if accounting, contracts, customers, bank date, or company close are affected.

## Expected answers

- Table or list with date, application, record, message, severity, blocking status, and action.
- Relation to job, service, and stage.

## Limits

- Do not state that an error is non-blocking without evidence of policy and actual state.
- This must be validated against the actual environment configuration.
