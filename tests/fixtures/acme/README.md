# Acme fixtures

Two near-identical Postgres databases for testing Migrant's engine: `acme_prod` and `acme_dev`.

```sh
./setup.sh                                   # default: postgresql://postgres:test@localhost:5433/postgres
ADMIN_URL=postgresql://user:pw@host:5432/postgres ./setup.sh
```

`setup.sh` drops and recreates only `acme_prod` and `acme_dev`. It needs `psql` and PostgreSQL 13+ on the server. The fixtures were load-tested on 18.

| File | Purpose |
|---|---|
| `01_schema.sql` | Shared baseline schema |
| `02_seed.sql` | Deterministic seed data (same in both) |
| `10_prod.sql` | Changes that make prod differ from the baseline |
| `11_dev.sql` | Changes that make dev differ from the baseline |
| `03_rls.sql` | Row level security shared by both, with deliberate conflicts |
| `12_rls_prod.sql`, `13_rls_dev.sql` | Subtle row level security differences |
| `DIFFERENCES.md` | Ground truth for cross-database questions |

## What's in the schema

7 schemas (`core`, `billing`, `catalog`, `sales`, `audit`, `analytics`, `legacy`), 27 tables in total, and:

- **Types:** enums, a domain over `citext`, a composite type (`core.address_t`)
- **Columns:** identity and generated columns (stored), arrays, jsonb, tsvector, tstzrange
- **Constraints:** FKs with different actions (cascade, set null, restrict), a deferrable FK, check constraints, unique constraints, an exclusion constraint (gist)
- **Indexes:** btree, partial, expression, covering (INCLUDE), GIN (jsonb_path_ops, trigram, tsvector, array), hash, BRIN
- **Code:** functions (sql and plpgsql), a procedure, triggers
- **Other objects:** a range-partitioned table with a default partition, views, a materialized view, comments
- **Access:** row level security policies, roles and grants

## Traps for single-database questions

These are deliberate. Prefer questions that exercise them.

| Trap | Where |
|---|---|
| Table with no primary key and no FKs | `legacy.import_staging`, `legacy."UserPrefs"` |
| Table with a PK but no relationships (orphan) | `legacy.orphan_lookup` |
| Mixed-case identifiers that need quoting | `legacy."UserPrefs"` (`"userId"`, `"Theme"`, `"Locale"`) |
| Reserved words as column names | `sales.order_notes."order"`, `sales.order_notes."group"` |
| FK without a supporting index | `core.api_keys.user_id` (both), `sales.orders.customer_id` (dev only) |
| Redundant index (duplicates a unique index) | `catalog.idx_products_sku_dup` |
| Similar-looking tables that are different things | `core.users` vs `sales.customers` |
| Partitioned table | `audit.events` and its three partitions |
| Column-level privilege gaps | `app_readonly` has no access to `core.api_keys` or `audit.*` |

## Seed sizes

200 users, 5 tenants, 300 customers, 2,100 orders, 4,200 order items, 500 products, 100 invoices, 200 audit events. Identical in both databases (dev also has about 30 wishlist rows).
