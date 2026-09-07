# JOB.LIST and batch jobs

## Purpose

- Explain JOB.LIST and its use for COB job monitoring and diagnosis.
- Standardize analysis of pending, failed, slow, or stuck jobs.

## When to use it

- Use it when COB does not progress because of a job.
- Use it when investigating status, sequence, dependency, Rerun, Restart, or Recovery.

## Key knowledge

- JOB.LIST is used to review batch jobs, sequence, status, timings, dependencies, and related errors.
- A job may be pending, running, completed, failed, stopped, or waiting for dependency.
- Rerun and Restart must be handled carefully because they may duplicate effects if the process is not idempotent.
- JOB.LIST correlates with EB.EOD.ERROR, TSA.STATUS, logs, Job Times, and COB stage.

## Operational validations

- Job.
- Status.
- Sequence.
- Dependencies.
- Start time.
- End time.
- Duration.
- Related error.
- Possible action.

## Diagnosis

- Pending job: check previous dependency, required service, calendar, and execution condition.
- Failed job: check error, logs, affected record, application, and correction possibility.
- Slow job: check Elapsed Time, volume, locks, database, CPU, memory, I/O, and historical comparison.
- Stuck job: check lock, owner process, service, agent, and resources.

## Recommendations

- Do not relaunch without validating whether the job already created postings, reports, or partial updates.
- Record timings by job for post-COB analysis.
- Escalate if the job affects date movement, accounting, or critical processes.

## Expected answers

- Job summary and probable cause.
- Cross-validations with errors, services, and logs.
- Safe suggested action with risk.

## Limits

- Do not assume that a long-running job has failed without comparison or blockage signal.
- This must be validated against the actual environment configuration.
