# ADR 0002 — Session model

**Status:** Accepted

## Context

The frontend and API are separate processes. Tokens must not be readable by injected JavaScript, and
the platform needs revocable sessions with a clear multi-organization story.

## Decision

Issue a short-lived **access JWT** and an opaque **refresh token**, both in `httpOnly` cookies. The
refresh token is stored only as a SHA-256 hash. Refresh tokens rotate on every use and belong to a
family. Presenting a revoked token triggers family-wide revocation.

Cookies are `SameSite=Lax`; state-changing requests with an explicit untrusted `Origin` are rejected.
The API also accepts a Bearer access token for non-browser automation and Postman.

## Consequences

- JavaScript never reads or stores the tokens.
- Refresh rotation limits replay and reuse is detectable.
- CSRF relies on SameSite plus Origin checks; a cross-site deployment would require CSRF tokens.
- Every refresh performs a database write; acceptable for session-scale traffic and valuable for
  revocation and audit.
- Organization switching deliberately rotates the refresh token and re-issues role claims.

## Alternatives considered

- **LocalStorage JWT** — simpler SPA integration but exposes tokens to XSS; rejected.
- **Server session store only** — simpler revocation but every API node needs shared lookup and
  CSRF protection; JWT access plus rotating refresh is a better balance here.
