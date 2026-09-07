# Pre-COB validations

## Purpose

- Define an operational checklist before starting COB.
- Reduce failures caused by pending data, configuration, services, authorizations, or incomplete dependencies.

## When to use it

- Use it before starting COB.
- Use it when COB does not start or stops in the first steps.
- Use it when an operational control checklist is required.

## Key knowledge

- Pre-COB confirms that the system is ready to close the day without carrying critical conditions.
- The scope may include users, services, interfaces, authorizations, pending transactions, locks, dates, parameters, and previous errors.
- Pre-COB services may prepare data, run validations, or prepare queues for batch.

## Operational validations

- Users: confirm critical sessions, online restrictions, and pending tasks.
- Data: check authorizations, unauthorized records, pending interfaces, queues, and messages.
- Errors: review previous EB.EOD.ERROR, logs, recurring exceptions, and unresolved errors.
- Services: confirm required TSA.SERVICE, clean TSA.STATUS, available agents, and no stopped services.
- Date: validate Business Date, Bank Date, calendars, companies, and holidays.
- Locks: review locked records, lock collisions, active processes, and long transactions.

## Diagnosis

- If a functional validation fails, identify application, record, company, and corrective action.
- If a service validation fails, check configuration, status, agents, permissions, logs, and dependency.
- If locks exist, identify owner process, duration, and risk before releasing or restarting.

## Recommendations

- Do not start COB with known blocking errors.
- Record accepted exceptions and their approval.
- Keep a repeatable checklist by company, module, and operational window.

## Expected answers

- Checklist by category.
- Risk of starting without validation.
- Recommended action for each finding.

## Limits

- Do not recommend cleanup or bypass without functional and technical approval.
- This must be validated against the actual environment configuration.
