# Security

## Assets

- Cross-tenant business data (agents, prompts, knowledge, runs, approvals)
- User identities, memberships and role assignments
- Session tokens and provider credential references
- Audit and usage records

## Threat model and controls

| Threat                           | Control                                                                                                                                        |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Horizontal tenant access         | Tenant ID from JWT claims only; every query filtered by tenant; cross-tenant reads return 404; integration test covers cross-tenant read/write |
| Vertical privilege escalation    | Server-side `requireRoles`; platform administrator checked separately; role claims embedded in short-lived JWT                                 |
| Stolen refresh token             | Opaque token, SHA-256 at rest, rotation on every refresh, reuse detection revokes the whole family                                             |
| Stolen access token              | 15-minute expiry; no refresh token accessible to JavaScript                                                                                    |
| XSS session theft                | Access and refresh cookies are `httpOnly`; no tokens in localStorage                                                                           |
| CSRF                             | `SameSite=Lax`, JSON API, and Origin rejection for unsafe methods from unknown origins                                                         |
| Credential stuffing              | Generic login failure message, auth rate limit (30/15 min), bcrypt cost 12                                                                     |
| SQL injection                    | Parameterized queries throughout; no request values interpolated into SQL                                                                      |
| Mass assignment                  | Strict Zod schemas reject unknown fields                                                                                                       |
| Oversized payloads               | JSON body limit 1 MB; prompt/content length bounds                                                                                             |
| Enumeration via IDs              | UUID identifiers; not-found responses do not disclose other tenants                                                                            |
| Log leakage                      | Pino redaction of authorization, cookies, set-cookie, password and token fields                                                                |
| Replay of refresh token          | Family revocation and `replaced_by` audit linkage                                                                                              |
| Wrong browser origin             | CORS allow-list plus explicit state-changing origin guard                                                                                      |
| Unbounded brute force / scraping | Global 300 req/min limit, auth-specific tighter limit                                                                                          |
| Dependency secrets in Git        | `.env` ignored; only `.env.example` placeholders committed                                                                                     |

## Role matrix (current slice)

| Action                         | Owner                    | Builder | Operator | Auditor |
| ------------------------------ | ------------------------ | ------- | -------- | ------- |
| View organization and members  | yes                      | yes     | yes      | yes     |
| Rename organization            | yes                      | no      | no       | no      |
| View agents and prompt history | yes                      | yes     | yes      | yes     |
| Create/update agents           | yes                      | yes     | no       | no      |
| Create prompt version          | yes                      | yes     | no       | no      |
| View platform tenant directory | platform-admin flag only | —       | —        | —       |

Platform administrators bypass tenant-role checks on ordinary routes. This is intentional for
operations, but all access is still logged. Production deployments should add explicit platform
admin approval and alerting around that flag.

## Session design

- Access JWT: HS256, issuer/audience checked, 15-minute default, includes user, organization, role,
  platform flag and `jti`.
- Refresh token: 32 random bytes encoded base64url, only its SHA-256 hash stored.
- Refresh rotation: every successful refresh revokes the old row and inserts a replacement in the
  same family.
- Reuse: presenting a revoked token revokes all active tokens in the family and returns 401.
- Logout: revokes the token family.
- Organization switch: validates target membership, revokes the current refresh token, issues a new
  family and new role claims.

## Cookie configuration

- `httpOnly: true`
- `sameSite: 'lax'`
- `secure: true` when `NODE_ENV=production` or `COOKIE_SECURE=true`
- Access cookie path `/`
- Refresh cookie path `/v1/auth`

For a deployment where the web and API are on different **sites** (not just subdomains), use a
same-origin reverse proxy. Changing to `SameSite=None` requires adding a CSRF token, which is not
implemented in this slice.

## Known limitations / next hardening steps

1. Add PostgreSQL RLS with a non-owner runtime role for defense in depth.
2. Add MFA and session management UI (list/revoke active sessions).
3. Add CSRF tokens if cookies must be sent cross-site.
4. Add secret manager integration for provider credentials; current schema stores references only.
5. Add audit-log retention and tamper-evident export.
6. Add per-tenant abuse limits and provider budget enforcement before executing agents.
7. Run dependency and container image scanning in CI.
