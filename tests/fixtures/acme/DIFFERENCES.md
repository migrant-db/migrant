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

## Row level security

### Hard-to-spot differences

Policy names are the same in both databases. Neither side is always the safe one, but here prod happens to be the stricter.

| ID | Object | acme_prod | acme_dev | Effect in dev |
|---|---|---|---|---|
| R01 | `invoices_tenant_isolation` | `= nullif(...)` | `= coalesce(nullif(...), tenant_id)` | no tenant set means every invoice is visible |
| R02 | `subscriptions_active_guard` | restrictive | permissive | active subscriptions of all tenants are visible |
| R03 | `tenants_public_directory` | `TO app_readonly` | `TO public` | every role can list all tenants |
| R04 | `customers_support_read` | `FOR SELECT` | all commands | support mode can write any tenant's customers |
| R05 | `order_items_visibility` | `a AND (b OR support)` | `a AND b OR support` | support mode sees all tenants' items |
| R06 | `api_keys_owner` | setting `app.user_id` | setting `app.userid` | owners see none of their keys |
| R07 | `users_self_update` `WITH CHECK` | pins `tenant_id` | does not | a user can move themselves to another tenant |
| R08 | `shipments_via_order` | `o.id = shipments.order_id` | `o.id = id`, which binds to `o.id` | any tenant with an order sees every shipment |
| R09 | `billing.invoices` | `FORCE` row level security | not forced | the table owner bypasses policies |
| R10 | `billing.payments` | row level security enabled | policy exists, RLS disabled | the policy does nothing |
| R11 | view `analytics.v_tenant_health` | `security_invoker` | runs as owner | the view bypasses RLS |

D07 (RLS disabled on `sales.orders` in dev) also still applies.

### Conflicts present in both

| ID | Object | Problem |
|---|---|---|
| C1 | `core.tenants` | `tenants_public_directory` is ORed with `tenants_self`, which defeats isolation for the roles it applies to |
| C2 | `core.user_roles` | RLS enabled with no policy: non-owners see nothing |
| C3 | `sales.order_notes` | only a restrictive policy: non-owners see nothing |

Superusers, including `postgres`, bypass all of this. Test with `SET ROLE app_readonly` or `app_rw`.
