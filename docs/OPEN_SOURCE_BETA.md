# Open Source Beta Model

## Goal

Provide a public beta that teams can run, validate, and extend, while allowing optional implementation services for enterprise rollout.

## Included In This Open Source Beta

- Source code for monitor UI and proxy routes
- Local scripts for start/stop and setup
- Demo mode and baseline configuration
- Lint/build-ready source structure for local validation

## Out Of Scope For Community Beta

- Guaranteed SLA support
- Turnkey production deployment in customer infrastructure
- Release-specific custom adapters for every Transact variant
- Custom Enquiries and custom workflow orchestration as managed service

## Optional Services On Request

- Assisted deployment for DEV/UAT/PROD
- Security hardening and operational readiness
- Custom API normalization by release
- Custom Enquiries and domain-specific monitor views
- Versioned delivery strategy and upgrade plan

## Delivery Approach

- Community beta remains in this public repository.
- Customer-specific implementation artifacts can be delivered in private repositories or private package feeds.
- Sensitive environment integration details must not be committed to this public repository.

## How To Request

Use:
- GitHub issue template: `Service Request: Deployment/Customization`
- Or open an issue and include the checklist from `docs/DEPLOYMENT_AND_CUSTOM_SERVICES.md`
