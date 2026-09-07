# Temenos Transact, T24, and COB basics

## Purpose

- Explain the fundamentals of Temenos, Transact, T24, Core Banking, Batch Processing, COB, and EOD.
- Provide functional context for operations, support, development, and monitoring users.

## When to use it

- Use it when asked what Temenos, Transact, T24, COB, or EOD means.
- Use it to explain why the closing process is critical for banking operations.

## Key knowledge

- Temenos is a banking software provider; Temenos Transact, historically known as T24, is a Core Banking platform.
- Core Banking supports products, customers, accounts, contracts, transactions, accounting, limits, payments, and operational processes.
- Online processing handles day activity; Batch Processing executes high-volume, deferred, or closing-dependent processes.
- Close of Business and End of Day refer to the batch process used to close the operational or banking day.
- COB processes pending events, loan schedules, accruals, interest calculation, interest posting, internal accounting, reports, batch jobs, Bank Date movement, and Start of Day preparation.

## Operational validations

- Confirm Business Date, Bank Date, company, calendar, COB window, and required service availability.
- Validate that no critical authorizations, interfaces, transactions, or errors remain before close.
- Confirm that expected reports and postings are part of the bank operational scope.

## Diagnosis

- If online and batch are confused, check whether the issue happens before, during, or after the date movement.
- If COB does not start, check prerequisites, users, services, date, previous errors, locks, and interfaces.
- If COB completes but the system is not available, check Start of Day, On-line, services, and functional validations.

## Recommendations

- Explain COB as a technical-functional process, not just as a job.
- Relate each symptom to bank date, stage, job, service, error, and logs.
- Avoid assuming that all banks execute the same stages or reports.

## Expected answers

- Short operational definitions.
- Clear distinction between Transact, T24, COB, EOD, online, and batch.
- Banking, operational, and accounting impact of close.

## Limits

- This must be validated against the actual environment configuration.
- I do not have enough information to confirm this with the loaded knowledge base if a specific parameterization is requested and not available.
