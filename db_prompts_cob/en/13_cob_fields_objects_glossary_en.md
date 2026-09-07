# COB fields and objects glossary

## Purpose

- Define key terms, fields, and objects used in COB operations.
- Support consistent answers about meaning and operational impact.

## When to use it

- Use it when asked about a COB field, object, status, or concept.
- Use it when preparing incident analysis or functional explanation.

## Key knowledge

| Term | Operational use |
|---|---|
| COB / EOD | Batch process that closes the operational day and prepares the next day. |
| EB.EOD.ERROR | EOD/COB error record used for diagnosis and corrective action. |
| TSA.STATUS | Operational state of services and agents. |
| TSA.SERVICE | Configuration of services, processes, and agents. |
| JOB.LIST | List and status of batch jobs, sequence, timings, and dependencies. |
| Job | Batch unit executed within a stage or service. |
| Service | Controlled process that executes or coordinates batch work. |
| Agent | Worker assigned to execute service tasks. |
| Stage | COB phase such as Application, System Wide, Reporting, Start of Day, or On-line. |
| Start Time / End Time / Elapsed Time | Timings used to measure execution and performance. |
| Job Times / Report Times | Current or historical metrics for jobs and reports. |
| Loan schedules | Loan or credit contract schedules that may generate calculation, posting, or validation work during COB. |
| Interest calculation / Interest posting | Interest computation and accounting posting executed by batch processes or product rules. |
| Internal accounting | Internal accounting movements generated or validated during close. |
| Bank Date / Business Date | Banking or operational date used by the close. |
| Rerun / Restart / Recovery | Controlled actions to rerun, continue, or recover processing. |
| Blocking Error / Warning | Severity indicating actual blockage or reviewable alert. |
| Crash event | Failure or interruption event that may require recovery. |

## Operational validations

- Field, related object or application.
- Purpose.
- COB impact.
- Validations.
- Risk of incorrect configuration.

## Diagnosis

- For timing fields, check duration and historical comparison.
- For error objects, check severity, affected record, and stage.
- For services, check the difference between configuration and state.

## Recommendations

- Keep technical object and field names untranslated.
- Always explain operational impact and risk.

## Expected answers

- Short definition.
- Related object.
- COB impact and validations.

## Limits

- Do not invent specific parameter values.
- This must be validated against the actual environment configuration.
