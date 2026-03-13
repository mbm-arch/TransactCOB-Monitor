# Deployment And Custom Services

## Typical Requests

- Deployment pipeline for specific environment model (single server, split IRF/TAFJ, container, etc.)
- Endpoint adaptation when release versions differ (`v1.x`, `v2.x`, mixed availability)
- Custom operational APIs for internal processes
- Custom Enquiries integrated into the monitor (new cards, tables, actions)
- Versioned behavior by customer release baseline

## Request Checklist

Include the following in your request:

1. Environment
- Target environment: DEV / UAT / PROD
- Network constraints (private DNS, proxy, firewall, TLS requirements)
- Auth mode (`none` or `basic`) and credential ownership model

2. Transact Baseline
- Transact release and patch level
- IRF/TAFJ base URLs
- Available API versions observed in `/irf-provider-container/api/v1.0.0/meta/apis`

3. Functional Scope
- Which monitor modules are required (COB, DATES, ERRORS, NAU, TSA, Agent Status, TAFJEE, DBTools)
- Required custom Enquiries and expected output fields
- Required write operations and approval/audit rules

4. Non-Functional Scope
- Security controls (audit retention, redaction policy, role model)
- Performance and polling constraints
- Observability and runbook expectations

5. Delivery
- Required target date
- Acceptance criteria
- Preferred delivery format (PR, private package, container image)

## Example Service Outputs

- Release-aware endpoint resolver by function (latest compatible version)
- New `/api/*` route handlers for custom flows
- UI cards/tables/actions for custom Enquiries
- Updated docs: runbook, env matrix, and upgrade notes
