# COB execution monitoring

## Purpose

- Guide near-real-time monitoring while COB is running.
- Correlate stages, services, jobs, errors, logs, and timing metrics.

## When to use it

- Use it during the COB window.
- Use it when lack of progress, slowness, error, or screen inconsistency is detected.

## Key knowledge

- Normal progress is observed through stage movement, completed jobs, reasonable timings, active services, and absence of blocking errors.
- Start Time, End Time, and Elapsed Time measure actual duration.
- Job Times and Report Times help separate processing slowness from report generation slowness.
- COB status, JOB.LIST, TSA.STATUS, EB.EOD.ERROR, and logs should be read together.

## Operational validations

- Confirm current stage, active job, last completed job, and pending queue.
- Review active, failed, stopped, or non-progressing services and agents.
- Monitor new errors in EB.EOD.ERROR and technical logs.
- Compare Elapsed Time against previous runs when history exists.

## Diagnosis

- No progress: check stuck job, pending dependency, down service, lock, functional error, or saturated resource.
- Slowness: check volume, database, CPU, memory, I/O, agents, locks, and recent changes.
- Inconsistency: validate whether the monitor, JOB.LIST, TSA.STATUS, and logs refer to the same run.

## Recommendations

- Escalate with minimum data: date, stage, job, service, status, timings, error, and last action.
- Do not restart components without validating dependency and accounting risk.
- Record relevant events for post-COB analysis.

## Expected answers

- Current state, progress or blockage signal, and next validation.
- Hypotheses separated into functional, technical, configuration, and performance causes.

## Limits

- Do not conclude that COB is stuck only because a job is long-running if volume may explain it.
- This must be validated against the actual environment configuration.
