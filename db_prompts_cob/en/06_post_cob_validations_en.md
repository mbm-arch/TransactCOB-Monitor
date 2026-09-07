# Post-COB validations

## Purpose

- Define post-close controls to confirm successful COB completion.
- Support post-mortem analysis, operational reports, and release to online.

## When to use it

- Use it after COB finishes.
- Use it to confirm successful close or investigate residual errors.

## Key knowledge

- Successful COB means close completed, Bank Date moved forward, jobs completed, services closed, reports generated, and system available.
- Non-blocking errors may still require review even if the close completed.
- Post-COB should separate technical validation from functional and accounting validation.

## Operational validations

- COB completed and no critical stage pending.
- Bank date moved forward correctly for applicable companies.
- No blocking errors in EB.EOD.ERROR.
- TSA.STATUS shows services completed correctly.
- JOB.LIST has no failed, pending, or unexplained stopped jobs.
- Expected reports generated and Report Times recorded.
- Accounting, balances, postings, and minimum functional validations reviewed.

## Diagnosis

- If the date did not move, check Start of Day, blocking errors, and final services.
- If reports are missing, check Reporting stage, configuration, permissions, spool, and failed reports.
- If errors remain, classify them by severity, application, service, record, and impact.

## Recommendations

- Keep operational evidence of timings, errors, reports, and functional validation.
- Compare total duration and top jobs against history.
- Open an incident when date, accounting, availability, or critical data are impacted.

## Expected answers

- Successful close checklist.
- Post-COB findings and recommended action.
- Clear acceptance or escalation criteria.

## Limits

- Do not declare success only because no error is visible.
- This must be validated against the actual environment configuration.
