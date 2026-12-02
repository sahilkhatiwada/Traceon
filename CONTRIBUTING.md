# Contributing

Thanks for helping improve Traceon. Please open an issue before making a large or
behavior-changing contribution so the design can be discussed first.

## Development setup

- Use Node.js 22 or later.
- Install dependencies with `npm ci`.
- Run `npm run typecheck`, `npm run lint`, `npm run format:check`, and `npm test`.
- Run `npm run build` before proposing packaging changes.

Keep changes focused, add tests for behavior changes, and update the README or changelog when
public behavior or configuration changes. Do not commit credentials, real production logs, or
unredacted personal data.

## Pull requests

Describe the problem, the chosen approach, any compatibility implications, and the commands
used to validate the change. CI must pass before merge. Avoid bundling unrelated formatting or
refactoring work.

## Reporting issues

Do not post secrets, access tokens, personal data, or sensitive customer traces in public issues.
For vulnerabilities, follow [SECURITY.md](SECURITY.md).
