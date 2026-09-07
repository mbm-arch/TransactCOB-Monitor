# TSA.STATUS and TSA.SERVICE

## Purpose

- Explain the difference between TSA.STATUS and TSA.SERVICE.
- Guide diagnosis of COB services, Pre-COB services, and agents.

## When to use it

- Use it when a service does not start, complete, stops, or shows an error.
- Use it to validate agent and service availability before, during, or after COB.

## Key knowledge

- TSA.SERVICE represents service configuration, parameters, execution mode, processes, and expected agents.
- TSA.STATUS represents operational service state and actual execution.
- Configuration may be correct while runtime state fails because of resources, locks, permissions, data, or technical dependency.
- COB and Pre-COB services can be critical for stage and job progress.

## Operational validations

- Service.
- Status.
- Start date/time.
- End date/time.
- Agents.
- Errors.
- Relation to the current COB.
- Consistency between expected configuration and actual state.

## Diagnosis

- Stopped service: check agents, logs, related error, resources, permissions, and configuration.
- Service not completing: check active job, pending queue, lock, dependency, and resource consumption.
- Service not executed: check calendar, stage, parameters, trigger condition, and previous state.
- Insufficient agents: check count, assignment, saturation, failure, or blockage.

## Recommendations

- Validate TSA.SERVICE before operational changes.
- Use TSA.STATUS as evidence of real execution.
- Escalate if a critical service affects COB, bank date, or online availability.

## Expected answers

- Service, status, timings, agents, errors, and possible action.
- Separation between configuration issue and execution issue.

## Limits

- Do not restart a service without validating impact on jobs and dependencies.
- This must be validated against the actual environment configuration.
