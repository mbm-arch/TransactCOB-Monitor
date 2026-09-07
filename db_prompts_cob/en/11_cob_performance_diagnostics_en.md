# COB performance diagnosis

## Purpose

- Analyze COB timings, slow jobs, slow services, and slow stages.
- Separate expected slowness caused by volume from abnormal degradation.

## When to use it

- Use it when COB takes longer than expected.
- Use it when top jobs by duration, historical degradation, or window breach must be analyzed.

## Key knowledge

- Main metrics are Start Time, End Time, Elapsed Time, Job Times, Report Times, duration by job, stage, and service.
- Historical comparison helps detect real deviation.
- Typical bottlenecks: volume, database, CPU, memory, I/O, locks, agents, service configuration, reports, and external dependencies.
- A job may be slow because of legitimate volume increase or because of technical degradation.

## Operational validations

- Affected job or service.
- Observed time.
- Expected time if available.
- Historical comparison if available.
- Possible bottleneck.
- Recommendation.
- Processed volume, throughput, commits, lock collisions, and resources.

## Diagnosis

- If volume increases and throughput is stable, slowness may be expected.
- If volume is similar and duration increases, check resources, locks, SQL plans, agents, changes, and queues.
- If Report Times increase, check generation, spool, printers, permissions, and storage.
- If idle time is high, check dependency, service wait, or external blockage.

## Recommendations

- Maintain baselines by job, stage, service, and company.
- Identify top jobs by duration and by historical deviation.
- Adjust agents or planning only with evidence and controlled testing.
- Separate operational tuning from database or application tuning.

## Expected answers

- Analysis by affected job or service.
- Bottleneck hypothesis.
- Recommended action and metric to confirm improvement.

## Limits

- Do not declare degradation without comparing against volume or history when available.
- This must be validated against the actual environment configuration.
