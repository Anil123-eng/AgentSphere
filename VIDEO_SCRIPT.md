# AgentSphere — Video Script (5–7 minutes)

**Tone:** confident, technical but accessible, demo-first  
**Total runtime target:** ~6 minutes  
**Presenter:** one narrator + screen capture of API + web UI

---

## 0:00–0:30 — Intro / Hook

> "AI agents are moving from chatbots to autonomous workers. But as they start taking actions — calling tools, executing workflows, spending tokens — the biggest risk isn't intelligence. It's control. How do you know what your agents did? How do you stop a runaway loop before it burns your budget? How do you keep tenants isolated?"
>
> "Meet AgentSphere: a multi-tenant AI platform with governance built in. Workflow orchestration, tool execution with encrypted secrets, quota and cost controls, runtime safety guards, and a full password reset flow — all with tenant isolation and audit trails."

**Visual:** Title card "AgentSphere" → quick cut of the web dashboard showing agents, workflows, usage, and safety tabs.

---

## 0:30–1:30 — Architecture & Stack

> "AgentSphere is split into three layers:"
>
> "**API** — FastAPI-style Express service in TypeScript, running on port 4000. PostgreSQL for data, Redis for job queues, JWT sessions with refresh tokens and HttpOnly cookies."
>
> "**Contracts** — shared Zod schemas and TypeScript interfaces so the API and frontend never drift out of sync."
>
> "**Web** — Next.js 16 app with Turbopack, React 19, Tailwind, and React Query."
>
> "Everything is scoped by `organization_id`. One tenant can never read or touch another tenant's data, runs, or secrets."

**Visual:** Simple diagram: Web (Next.js) ↔ API (Express) ↔ PostgreSQL + Redis. Call out tenant isolation arrow.

---

## 1:30–3:30 — Live Demo

*Split into three quick scenes.*

### Scene 1: Register & Password Reset (~45s)

> "Let's start onboarding. I'll register a new organization — display name, slug, strong password. Notice the real-time password strength checker enforcing length, uppercase, numbers, and symbols."
>
> "Forgot your password? I'll trigger 'Forgot password,' which generates a single-use, SHA-256-hashed reset token valid for one hour. Click the link in the email simulator, set a new password, and you're back in."

**Visual:** Web register page → password requirements light up green → forgot-password page → reset-password page → login success.

### Scene 2: Create Agent + Execute a Tool (~60s)

> "Inside the dashboard, I create an HTTP tool — say, a Slack webhook — with an encrypted secret stored server-side. The secret never comes back in the response."
>
> "I execute the tool with a payload. The API signs the request with the secret, enforces a timeout, and returns latency, status, and output — plus an audit log entry recording who ran it and when."

**Visual:** Tools page → create tool → execute → see JSON result with `latencyMs`, `status`, `output`.

### Scene 3: Workflow Run with Safety Guard (~60s)

> "Now a workflow. I start a run with a step that calls an LLM. Attached to it is an execution guard: max 10 steps, 300 seconds, $2.00 cost cap."
>
> "If an agent tries to loop forever, the guard stops it mid-run and returns `409 STEP_LIMIT_EXCEEDED`. The incident is auto-recorded as a `runaway_loop` — visible in the safety tab with severity and resolution status."

**Visual:** Workflows page → start run → guard check → simulated stoppage → Incidents page showing the recorded incident.

---

## 3:30–4:30 — Governance Layer (Assessments 14 & 15)

> "Two control planes keep this safe at scale."
>
> "**Quota controls (Assessment 14):** per-organization limits on daily runs, tokens, and cost. Before any run starts, `checkQuota` runs server-side — not in the UI — so enforcement can't be bypassed. Denials return `409 QUOTA_EXCEEDED`."
>
> "**Safety & incidents (Assessment 15):** circuit breakers per provider — after N failures, calls to that provider are rejected until recovery. Execution guards stop runaway loops. Incidents are typed: cost spike, provider outage, cross-tenant access, incorrect tool execution."

**Visual:** Quota config page → set max cost → attempt run over limit → see denial. Then Safety page → circuit breaker list → incidents table.

---

## 4:30–5:30 — Security & Password Flow

> "On the auth side: bcrypt cost 12, password strength validation on register, and the forgot/reset flow we saw earlier. Tokens are hashed before storage, expire after one hour, and are single-use. Sessions use HttpOnly cookies — no token in localStorage."
>
> "All of this is tested: 81 integration tests passing across 15 test files, covering auth, quotas, safety, tool execution, and cross-tenant isolation."

**Visual:** Terminal showing `vitest run` → 81 passed / 15 files.

---

## 5:30–6:00 — Outro

> "AgentSphere gives you autonomous AI with guardrails: tenant isolation, encrypted secrets, quota enforcement, runtime safety, and full auditability. Whether you're running one agent or a hundred, you stay in control."
>
> "Thanks for watching. Repo and docs are linked below."

**Visual:** Dashboard overview shot → fade to "AgentSphere" + repo link.

---

## Production Notes

- **B-roll:** terminal commands (`npm test`, `npm run db:migrate`), Swagger/OpenAPI docs at `/api-docs`, Postman/Insomnia curl examples.
- **Avoid:** showing real secrets, JWT values, or database passwords on screen.
- **Pacing:** keep each demo scene under 60 seconds; narrate over the clicks, don't wait for slow loads.
