# Security policy

## Supported versions

Security fixes are applied to the latest supported release. Before the first public release,
please use the repository's default branch and check release notes for fixes.

## Reporting a vulnerability

Do not report vulnerabilities in a public issue. Use GitHub's private vulnerability reporting
for this repository once enabled, or contact the maintainers privately through the repository's
security contact. The repository owner must configure that private contact before publishing.

Please include affected versions, impact, a concise reproduction, and any suggested mitigation.
Do not include real credentials, production payloads, or unrelated third-party data. The
maintainers will acknowledge reports and coordinate a fix and disclosure timeline.

## Security design

Request and response bodies and headers are not captured by default. Captured values are
redacted before being passed to logger adapters. Incoming request IDs are rejected unless
explicitly trusted and validated. Logger failures do not block responses. Applications remain
responsible for limiting access to logs and setting suitable retention periods.
