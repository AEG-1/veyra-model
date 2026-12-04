# Security policy

## Sensitive material

Treat the following as private and never commit them to this repository:

- GitHub tokens, API keys, cookies, authorization headers, passwords or session identifiers.
- Browser profiles, local storage, authenticated HARs, raw private response captures or account-specific exports.
- Unredacted logs that may contain request headers, tokens, identifiers or personal data.
- Private source-capture bundles unless their retention and publication have been explicitly approved.

HAR files commonly include session cookies and headers. Keep raw HAR input local and use the approved admission/linking workflow. Publish only material that has been reviewed for secrets and is permitted by the active VEYRA Operating Plan 06.

## Reporting

Do not open a public issue containing credentials, private capture data or a live exploit. Remove the secret from the shared context, rotate/revoke it at its issuer, and use a private reporting route available to the repository owner.

## Runtime safety

Production action submission and activation must remain hard-locked until every required gate passes for the exact shipped hashes and the explicit Gate E release decision is made. Never include live endpoints or credentials in test fixtures.
