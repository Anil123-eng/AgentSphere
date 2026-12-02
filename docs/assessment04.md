# Assessment 04 — AI platform security

This increment adds defence-in-depth controls: tenant isolation (already enforced by
deriving the tenant from the verified principal), **encrypted secret storage**, **scoped
API keys**, **tool allowlists**, **prompt-injection screening**, and **output redaction**.

## What was added

- **Encrypted secret storage** (`apps/api/src/lib/secret-box.ts`) — AES-256-GCM with a
  32-byte key from `SECRET_ENCRYPTION_KEY`. `PUT/DELETE /v1/tools/:id/secret` store only
  the ciphertext envelope in `tools.secret_ref`; the plaintext is never persisted or
  returned by any endpoint.
- **Scoped API keys** (`migrations/0005_assessment04_api_keys.sql`,
  `apps/api/src/modules/apikeys/`) — keys are `ask_<prefix>_<secret>`; only a SHA-256 hash
  is stored. Creation returns the plaintext exactly once. Keys carry an explicit scope list
  and optional expiry, and can be revoked. The `authenticateAny` middleware accepts a
  session **or** a scoped key, and `requireScope(...)` enforces scopes on execution routes.
- **Tool allowlists** (`agent_tools`) — `GET/PUT /v1/agents/:id/tools` manage an agent's
  allowlist. Execution rejects a `toolId` that is not in the agent's allowlist with
  `403 FORBIDDEN`.
- **Prompt-injection screening** (`apps/api/src/lib/prompt-guard.ts`) — agent system
  prompts and new prompt versions are screened for instruction-override, role-reassignment
  and fake-role-marker patterns; matches are rejected with `400 PROMPT_INJECTION_DETECTED`.
- **Output safeguards** (`apps/api/src/lib/redact.ts`) — model output is redacted for
  credentials, bearer tokens, secret assignments, emails and phone numbers before it is
  stored or returned; the run records `redacted`/`redactionLabels`.

## Design decisions

- **Encrypt, never store plaintext.** Envelope encryption keeps the plaintext transient;
  the database only ever holds ciphertext that is useless without the key.
- **Hash API keys, show once.** A SHA-256 hash is sufficient to authenticate without ever
  needing to recover the key, and the one-time reveal bounds exposure.
- **Scopes are the API-key permission model.** Interactive sessions keep role-based access;
  machine keys are constrained to the minimum scopes they need.
- **Defence in depth.** Injection screening, allowlists and redaction are independent
  layers; each fails closed with a safe error and none relies on the UI.

## Setup & usage

Set a real key before any non-local deployment (generate with
`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`):

```dotenv
SECRET_ENCRYPTION_KEY=<base64 of 32 random bytes>
```

```bash
# Store an encrypted tool secret (plaintext never returned)
curl -s -X PUT http://localhost:4000/v1/tools/<id>/secret \
  -H 'Content-Type: application/json' -d '{"value":"sk_live_..."}' -b cookies.txt

# Create a scoped API key (plaintext shown once)
curl -s -X POST http://localhost:4000/v1/api-keys \
  -H 'Content-Type: application/json' \
  -d '{"name":"CI","scopes":["runs:write","runs:read"]}' -b cookies.txt

# Use the key to run an agent (no session cookie required)
curl -s -X POST http://localhost:4000/v1/agents/<id>/runs \
  -H "Authorization: Bearer ask_..." -H 'Content-Type: application/json' \
  -d '{"message":"Run from CI."}'
```

## Tests

```bash
npm run test:api -- assessment04
```

Covers scoped-key issuance and scope enforcement, encrypted secret round-trip with no
plaintext leakage, allowlist enforcement, prompt-injection rejection, output redaction,
and input validation plus cross-tenant key isolation. Captured output:
[assessment04-test-run.txt](assessment04-test-run.txt).