-- Acme: shared baseline schema for acme_prod and acme_dev.
-- Multi-tenant SaaS: identity, billing, catalog, sales, audit, analytics, legacy.
-- Per-environment differences are applied afterwards by 10_prod.sql / 11_dev.sql.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE SCHEMA core;
CREATE SCHEMA billing;
CREATE SCHEMA catalog;
CREATE SCHEMA sales;
CREATE SCHEMA audit;
CREATE SCHEMA analytics;
CREATE SCHEMA legacy;

COMMENT ON SCHEMA core      IS 'Tenants, users, roles and API keys';
COMMENT ON SCHEMA billing   IS 'Plans, subscriptions, invoices and payments';
COMMENT ON SCHEMA catalog   IS 'Products, categories and inventory';
COMMENT ON SCHEMA sales     IS 'Customers, orders and shipments';
COMMENT ON SCHEMA audit     IS 'Partitioned change log';
COMMENT ON SCHEMA analytics IS 'Reporting views';
COMMENT ON SCHEMA legacy    IS 'Pre-migration leftovers, intentionally untidy';

-- Roles are cluster-wide, so create them only once.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_readonly') THEN
    CREATE ROLE app_readonly NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_rw') THEN
    CREATE ROLE app_rw NOLOGIN;
  END IF;
END $$;

-- ---------------------------------------------------------------- core ----

CREATE TYPE core.user_status AS ENUM ('invited', 'active', 'suspended', 'deleted');

CREATE DOMAIN core.email_address AS citext
  CHECK (VALUE ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');

CREATE TYPE core.address_t AS (
  line1        text,
  line2        text,
  city         text,
  region       text,
  postal_code  text,
  country_code char(2)
);

CREATE FUNCTION core.touch_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE TABLE core.tenants (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug       text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  name       text NOT NULL,
  plan_tier  text NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'pro', 'enterprise')),
  settings   jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
COMMENT ON TABLE core.tenants IS 'One row per customer organization';
COMMENT ON COLUMN core.tenants.plan_tier IS 'Denormalized copy of the active billing plan';

CREATE TABLE core.users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id     uuid NOT NULL REFERENCES core.tenants (id) ON DELETE CASCADE,
  email         core.email_address NOT NULL,
  full_name     text NOT NULL,
  phone         text,
  status        core.user_status NOT NULL DEFAULT 'invited',
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_users_tenant_email UNIQUE (tenant_id, email)
);
COMMENT ON COLUMN core.users.phone IS 'E.164 format';
CREATE INDEX idx_users_active ON core.users (tenant_id, last_login_at DESC) WHERE status = 'active';
CREATE INDEX idx_users_name_trgm ON core.users USING gin (full_name gin_trgm_ops);

CREATE TABLE core.roles (
  id          smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        text NOT NULL UNIQUE,
  description text
);

CREATE TABLE core.user_roles (
  user_id    bigint   NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
  role_id    smallint NOT NULL REFERENCES core.roles (id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by bigint REFERENCES core.users (id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, role_id)
);

-- user_id has no supporting index on purpose (FK without index).
CREATE TABLE core.api_keys (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    bigint NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
  key_hash   bytea NOT NULL,
  prefix     text NOT NULL,
  scopes     text[] NOT NULL DEFAULT '{}',
  expires_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX idx_api_keys_prefix ON core.api_keys USING hash (prefix);

CREATE TRIGGER trg_tenants_touch BEFORE UPDATE ON core.tenants
  FOR EACH ROW EXECUTE FUNCTION core.touch_updated_at();
CREATE TRIGGER trg_users_touch BEFORE UPDATE ON core.users
  FOR EACH ROW EXECUTE FUNCTION core.touch_updated_at();

-- -------------------------------------------------------------- billing ----

CREATE TYPE billing.invoice_status AS ENUM ('draft', 'open', 'paid', 'void');

CREATE TABLE billing.plans (
  code          text PRIMARY KEY,
  name          text NOT NULL,
  monthly_price numeric(10, 2) NOT NULL CHECK (monthly_price >= 0),
  features      jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE billing.subscriptions (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES core.tenants (id) ON DELETE CASCADE,
  plan_code text NOT NULL REFERENCES billing.plans (code),
  period    tstzrange NOT NULL,
  status    text NOT NULL DEFAULT 'active',
  CONSTRAINT excl_subscriptions_no_overlap EXCLUDE USING gist (tenant_id WITH =, period WITH &&)
);

CREATE FUNCTION billing.calc_tax(amount numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE AS $$ SELECT round(amount * 0.18, 2) $$;

CREATE TABLE billing.invoices (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id       uuid NOT NULL REFERENCES core.tenants (id),
  subscription_id uuid REFERENCES billing.subscriptions (id) ON DELETE SET NULL,
  number          text NOT NULL UNIQUE,
  issued_at       date NOT NULL,
  due_at          date NOT NULL,
  subtotal        numeric(12, 2) NOT NULL,
  total           numeric(12, 2) NOT NULL,
  status          billing.invoice_status NOT NULL DEFAULT 'draft',
  CONSTRAINT chk_invoices_dates CHECK (due_at >= issued_at)
);
CREATE INDEX idx_invoices_tenant_status ON billing.invoices (tenant_id, status) INCLUDE (total);

CREATE TABLE billing.invoice_items (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice_id  bigint NOT NULL REFERENCES billing.invoices (id) ON DELETE CASCADE,
  description text NOT NULL,
  quantity    integer NOT NULL CHECK (quantity > 0),
  unit_price  numeric(12, 2) NOT NULL,
  line_total  numeric(14, 2) GENERATED ALWAYS AS (quantity * unit_price) STORED
);
CREATE INDEX idx_invoice_items_invoice ON billing.invoice_items (invoice_id);

CREATE TABLE billing.payments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id   bigint NOT NULL REFERENCES billing.invoices (id),
  amount       numeric(12, 2) NOT NULL CHECK (amount > 0),
  method       text NOT NULL,
  paid_at      timestamptz NOT NULL DEFAULT now(),
  provider_ref text UNIQUE
);
CREATE INDEX idx_payments_invoice ON billing.payments (invoice_id);

-- -------------------------------------------------------------- catalog ----

CREATE TABLE catalog.categories (
  id        integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parent_id integer REFERENCES catalog.categories (id),
  name      text NOT NULL,
  slug      text NOT NULL UNIQUE
);

CREATE TABLE catalog.products (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku         text NOT NULL UNIQUE,
  name        text NOT NULL,
  description text,
  price       numeric(10, 2) NOT NULL CHECK (price >= 0),
  attrs       jsonb NOT NULL DEFAULT '{}'::jsonb,
  tags        text[] NOT NULL DEFAULT '{}',
  search      tsvector GENERATED ALWAYS AS (
                to_tsvector('english', coalesce(name, '') || ' ' || coalesce(description, ''))
              ) STORED,
  created_at  timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN catalog.products.price IS 'List price in USD';
CREATE INDEX idx_products_search ON catalog.products USING gin (search);
CREATE INDEX idx_products_attrs ON catalog.products USING gin (attrs jsonb_path_ops);
CREATE INDEX idx_products_tags ON catalog.products USING gin (tags);
CREATE INDEX idx_products_name_trgm ON catalog.products USING gin (name gin_trgm_ops);
CREATE INDEX idx_products_brand ON catalog.products ((attrs ->> 'brand'));
-- Redundant: duplicates the unique index on sku.
CREATE INDEX idx_products_sku_dup ON catalog.products (sku);

CREATE TABLE catalog.product_categories (
  product_id  bigint  NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
  category_id integer NOT NULL REFERENCES catalog.categories (id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, category_id)
);
CREATE INDEX idx_product_categories_category ON catalog.product_categories (category_id);

CREATE TABLE catalog.inventory (
  product_id     bigint NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
  warehouse_code text   NOT NULL,
  on_hand        integer NOT NULL CHECK (on_hand >= 0),
  reserved       integer NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, warehouse_code),
  CONSTRAINT chk_inventory_reserved CHECK (reserved >= 0 AND reserved <= on_hand)
);

-- ---------------------------------------------------------------- sales ----

CREATE TYPE sales.order_status AS ENUM ('pending', 'paid', 'shipped', 'delivered', 'cancelled');

CREATE TABLE sales.customers (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id        uuid NOT NULL REFERENCES core.tenants (id) ON DELETE CASCADE,
  email            core.email_address NOT NULL,
  name             text NOT NULL,
  billing_address  core.address_t,
  shipping_address core.address_t,
  CONSTRAINT uq_customers_tenant_email UNIQUE (tenant_id, email)
);

CREATE TABLE sales.orders (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   uuid NOT NULL REFERENCES core.tenants (id),
  customer_id bigint NOT NULL REFERENCES sales.customers (id),
  status      sales.order_status NOT NULL DEFAULT 'pending',
  placed_at   timestamptz NOT NULL DEFAULT now(),
  total       numeric(12, 2) NOT NULL DEFAULT 0,
  currency    char(3) NOT NULL DEFAULT 'USD',
  metadata    jsonb,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
-- No index on customer_id: the FK is unsupported until a later migration.
CREATE INDEX idx_orders_tenant_placed ON sales.orders (tenant_id, placed_at DESC);
CREATE INDEX idx_orders_pending ON sales.orders (placed_at) WHERE status = 'pending';
CREATE INDEX idx_orders_placed_brin ON sales.orders USING brin (placed_at);

CREATE TRIGGER trg_orders_touch BEFORE UPDATE ON sales.orders
  FOR EACH ROW EXECUTE FUNCTION core.touch_updated_at();

CREATE TABLE sales.order_items (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id   bigint NOT NULL,
  product_id bigint NOT NULL REFERENCES catalog.products (id),
  quantity   integer NOT NULL,
  unit_price numeric(10, 2) NOT NULL,
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES sales.orders (id),
  CONSTRAINT uq_order_items_order_product UNIQUE (order_id, product_id),
  CONSTRAINT chk_qty_positive CHECK (quantity >= 0)
);

CREATE TABLE sales.shipments (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id        bigint NOT NULL REFERENCES sales.orders (id) DEFERRABLE INITIALLY DEFERRED,
  carrier         text NOT NULL,
  tracking_number text,
  shipped_at      timestamptz,
  delivered_at    timestamptz,
  CONSTRAINT chk_shipments_dates CHECK (delivered_at IS NULL OR delivered_at >= shipped_at)
);
CREATE INDEX idx_shipments_order ON sales.shipments (order_id);
CREATE INDEX idx_shipments_tracking ON sales.shipments (tracking_number);

-- Reserved words as column names: any generated SQL must quote them.
CREATE TABLE sales.order_notes (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id bigint NOT NULL REFERENCES sales.orders (id) ON DELETE CASCADE,
  "order"  smallint NOT NULL DEFAULT 0,
  "group"  text,
  note     text NOT NULL
);
CREATE INDEX idx_order_notes_order ON sales.order_notes (order_id);

CREATE FUNCTION sales.order_total(p_order_id bigint) RETURNS numeric
LANGUAGE sql STABLE AS $$
  SELECT coalesce(sum(quantity * unit_price), 0) FROM sales.order_items WHERE order_id = p_order_id
$$;

CREATE PROCEDURE sales.cancel_order(p_order_id bigint)
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE sales.orders SET status = 'cancelled'
   WHERE id = p_order_id AND status IN ('pending', 'paid');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order % cannot be cancelled', p_order_id;
  END IF;
END $$;

ALTER TABLE sales.customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY customers_tenant_isolation ON sales.customers
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------- audit ----

CREATE TABLE audit.events (
  id            bigint GENERATED ALWAYS AS IDENTITY,
  occurred_at   timestamptz NOT NULL DEFAULT now(),
  actor_user_id bigint,
  table_name    text NOT NULL,
  action        text NOT NULL,
  old_row       jsonb,
  new_row       jsonb,
  PRIMARY KEY (id, occurred_at)
) PARTITION BY RANGE (occurred_at);

CREATE TABLE audit.events_2026_q1 PARTITION OF audit.events
  FOR VALUES FROM ('2026-01-01') TO ('2026-04-01');
CREATE TABLE audit.events_2026_q2 PARTITION OF audit.events
  FOR VALUES FROM ('2026-04-01') TO ('2026-07-01');
CREATE TABLE audit.events_default PARTITION OF audit.events DEFAULT;

CREATE INDEX idx_events_table_time ON audit.events (table_name, occurred_at);

CREATE FUNCTION audit.log_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO audit.events (actor_user_id, table_name, action, old_row, new_row)
  VALUES (
    nullif(current_setting('app.user_id', true), '')::bigint,
    TG_TABLE_NAME,
    TG_OP,
    CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END
  );
  RETURN NULL;
END $$;

CREATE TRIGGER trg_audit_users AFTER INSERT OR UPDATE OR DELETE ON core.users
  FOR EACH ROW EXECUTE FUNCTION audit.log_change();

-- ------------------------------------------------------------ analytics ----

CREATE VIEW analytics.v_revenue_daily AS
SELECT date_trunc('day', placed_at)::date AS day,
       count(*)                           AS orders,
       sum(total)                         AS revenue
  FROM sales.orders
 WHERE status <> 'cancelled'
 GROUP BY 1;

CREATE VIEW analytics.v_tenant_health AS
SELECT t.id AS tenant_id,
       t.slug,
       count(DISTINCT u.id) FILTER (WHERE u.status = 'active') AS active_users,
       count(DISTINCT i.id) FILTER (WHERE i.status = 'open')   AS open_invoices
  FROM core.tenants t
  LEFT JOIN core.users u ON u.tenant_id = t.id
  LEFT JOIN billing.invoices i ON i.tenant_id = t.id
 GROUP BY t.id, t.slug;

CREATE MATERIALIZED VIEW analytics.mv_top_products AS
SELECT p.id AS product_id, p.sku, sum(oi.quantity) AS units_sold
  FROM catalog.products p
  JOIN sales.order_items oi ON oi.product_id = p.id
 GROUP BY p.id, p.sku
WITH NO DATA;
CREATE UNIQUE INDEX idx_mv_top_products_id ON analytics.mv_top_products (product_id);

-- --------------------------------------------------------------- legacy ----

-- No primary key, no foreign keys.
CREATE TABLE legacy.import_staging (
  raw_payload text,
  loaded_at   timestamptz DEFAULT now()
);

-- Mixed-case identifiers: any generated SQL must quote them.
CREATE TABLE legacy."UserPrefs" (
  "userId" integer,
  "Theme"  text,
  "Locale" text
);

-- Has a primary key but is referenced by nothing and references nothing.
CREATE TABLE legacy.orphan_lookup (
  code  text PRIMARY KEY,
  label text NOT NULL
);

-- --------------------------------------------------------------- grants ----

GRANT USAGE ON SCHEMA core, billing, catalog, sales, analytics TO app_readonly, app_rw;
GRANT SELECT ON ALL TABLES IN SCHEMA billing, catalog, sales, analytics TO app_readonly;
GRANT SELECT ON core.tenants, core.users, core.roles TO app_readonly;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA sales TO app_rw;
