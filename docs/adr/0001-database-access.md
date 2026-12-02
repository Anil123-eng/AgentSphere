# ADR 0001 — PostgreSQL access layer

**Status:** Accepted

## Context

The platform needs tenant isolation, composite tenant-safe foreign keys, transactions, indexes,
optimistic concurrency and explicit SQL migrations. The selected ORM/query layer must remain
understandable to reviewers and support PostgreSQL features without escape hatches everywhere.

## Decision

Use **node-postgres (`pg`) with hand-written SQL migrations and small typed repository functions**.
Use the `Db` interface so repositories can run inside transactions without coupling to a global pool.

Migrations are checksum-verified SQL files applied under a PostgreSQL advisory lock. Applied files
must not change; schema evolution happens in new files.

## Consequences

- Every tenant-scoped query shows its `organization_id` predicate in review.
- Transactions, row locks, `FOR UPDATE`, composite FKs and partial indexes are first-class.
- Row mapping is manual but localized in repository/service modules.
- The team must maintain SQL discipline; integration tests run against real PostgreSQL.
- Adding RLS later is straightforward because the connection and transaction boundaries exist.

## Alternatives considered

- **Prisma** — strong DX but adds generated client coupling and hides SQL in complex tenant cases.
- **Drizzle** — good typed query builder, but raw SQL still needed for composite tenant FKs and
  migrations; the additional abstraction was not justified for the current schema size.
