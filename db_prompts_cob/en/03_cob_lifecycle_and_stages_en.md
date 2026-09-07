# COB lifecycle and stages

## Purpose

- Describe the general COB lifecycle and typical stages.
- Help interpret progress, dependencies, and configuration-driven variations.

## When to use it

- Use it when asked which COB stages exist or what happens in each stage.
- Use it when analyzing normal progress, blockage, or stage-level delay.

## Key knowledge

- COB is commonly organized into stages such as Application, System Wide, Reporting, Start of Day, and On-line.
- Application runs application or module-level processing, including events, funds, loans, deposits, payments, or other specific processes.
- System Wide runs system-wide processing, including interest, charges, revaluation, accounting, or other global processes.
- Reporting generates main reports, balances, journals, operational listings, or configured reports.
- Start of Day changes to the new bank date and prepares the next operational day.
- On-line runs non-critical or post-online processes after the system has returned to online mode.
- The sequence can vary by release, active modules, companies, calendars, architecture, and parameterization.

## Operational validations

- Confirm current stage, percentage, last completed job, active job, and next dependency.
- Check that the bank date changes only when expected.
- Do not consider Reporting or Start of Day complete until reports, services, and online availability are validated.

## Diagnosis

- If Application does not progress, check functional jobs, events, locked records, and EB.EOD.ERROR.
- If System Wide is slow, check volume, accounting, interest, CPU, database, I/O, locks, and agents.
- If Reporting fails, check expected reports, printers, spool, permissions, and Report Times.
- If Start of Day fails, check Bank Date movement, final services, and blocking errors.

## Recommendations

- Correlate each stage with JOB.LIST, TSA.STATUS, logs, and timing metrics.
- Compare stage duration against previous runs when history exists.
- Escalate if delay affects the operational window, accounting, or online opening.

## Expected answers

- List of stages with a short explanation.
- What to check in each stage.
- Warning that behavior can vary by configuration.

## Limits

- Do not assume that every installation has exactly five stages.
- This must be validated against the actual environment configuration.
