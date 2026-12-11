# Ground truth: acme_prod vs acme_dev

Verified by diffing `pg_dump -s` of both databases after `setup.sh`. Anything not listed here is identical, including data (apart from D02 and D05 below).

| ID | Object | acme_prod | acme_dev | Kind |
|---|---|---|---|---|
| D01 | `billing.invoices.tax_amount` | `numeric(12,2) NOT NULL DEFAULT 0` | missing | column only in prod |
| D02 | `core.users.beta_flags` | missing | `jsonb` | column only in dev |
| D03 | `catalog.products.price` | `numeric(12,2)` | `numeric(10,2)` | type |
| D04 | `sales.idx_orders_customer_created` on `sales.orders (customer_id, placed_at DESC)` | exists | missing | index |
| D05a | table `billing.credit_notes` (+ `idx_credit_notes_invoice`) | exists | missing | table only in prod |
| D05b | table `sales.wishlists` (about 30 rows) | missing | exists | table only in dev |
| D06 | enum `sales.order_status` | has `refunded` | no `refunded` | enum value |
| D07 | RLS on `sales.orders` (policy `orders_tenant_isolation`) | enabled | disabled, no policy | policy |
| D08 | `billing.calc_tax` | rate 0.20 | rate 0.18 | function body |
| D09 | trigger `trg_audit_orders` on `sales.orders` | exists | missing | trigger |
| D10 | check `chk_qty_positive` on `sales.order_items` | `quantity > 0` | `quantity >= 0` | constraint (same name) |
| D11 | view `analytics.v_revenue_daily` | counts only `paid`, `shipped`, `delivered` | counts everything except `cancelled` | view definition |
| D12 | FK `fk_order_items_order` | `ON DELETE CASCADE` | no action | FK action |
| D13 | `core.users.phone` | `NOT NULL` | nullable | nullability |
| D14 | `core.tenants.plan_tier` default | `'pro'` | `'free'` | default |
| D15 | extension `hstore` | not installed | installed | extension |
| D16 | `sales.shipments` tracking column | `tracking_no` | `tracking_number` | rename (looks like drop + add) |
| D17 | `GRANT SELECT ON billing.credit_notes` to `app_readonly` | yes | table absent | grant |

## Consequences worth testing

- Migrating dev → prod: D05b (`wishlists`) and D02 (`beta_flags`) are things prod doesn't have. A correct "make prod match dev" migration would add them, but a correct "make dev match prod" migration would drop them or leave them alone, and the model should say which.
- D06 requires `ALTER TYPE ... ADD VALUE`, which can't run inside a transaction block on older Postgres versions and can't be used in the same transaction that adds it.
- D12 needs the old FK dropped and re-created.
- D10 and D12 keep the same constraint name, so name-based diffs miss them.
- D13 on a table with existing NULLs would fail; here every prod and dev row has a phone, so it is safe.
- D16 is a rename. A naive diff reports a drop and an add, which loses data.
- D11 and D08 are body-only changes with identical signatures and columns.
