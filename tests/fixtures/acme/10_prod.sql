-- acme_prod: the "ahead" environment. Every statement here is one entry in DIFFERENCES.md.

-- D01 column only in prod
ALTER TABLE billing.invoices ADD COLUMN tax_amount numeric(12, 2) NOT NULL DEFAULT 0;
UPDATE billing.invoices SET tax_amount = billing.calc_tax(subtotal);

-- D03 wider price type
ALTER TABLE catalog.products ALTER COLUMN price TYPE numeric(12, 2);

-- D04 index only in prod (also fixes the unindexed orders.customer_id FK)
CREATE INDEX idx_orders_customer_created ON sales.orders (customer_id, placed_at DESC);

-- D05 table only in prod
CREATE TABLE billing.credit_notes (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice_id bigint NOT NULL REFERENCES billing.invoices (id),
  amount     numeric(12, 2) NOT NULL CHECK (amount > 0),
  reason     text,
  issued_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_credit_notes_invoice ON billing.credit_notes (invoice_id);

-- D06 extra enum value
ALTER TYPE sales.order_status ADD VALUE 'refunded';

-- D07 row level security on orders
ALTER TABLE sales.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY orders_tenant_isolation ON sales.orders
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- D08 different function body (20% instead of 18%)
CREATE OR REPLACE FUNCTION billing.calc_tax(amount numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE AS $$ SELECT round(amount * 0.20, 2) $$;

-- D09 audit trigger only in prod
CREATE TRIGGER trg_audit_orders AFTER INSERT OR UPDATE OR DELETE ON sales.orders
  FOR EACH ROW EXECUTE FUNCTION audit.log_change();

-- D10 stricter check constraint, same name
ALTER TABLE sales.order_items DROP CONSTRAINT chk_qty_positive;
ALTER TABLE sales.order_items ADD CONSTRAINT chk_qty_positive CHECK (quantity > 0);

-- D11 different view definition, same columns
CREATE OR REPLACE VIEW analytics.v_revenue_daily AS
SELECT date_trunc('day', placed_at)::date AS day,
       count(*)                           AS orders,
       sum(total)                         AS revenue
  FROM sales.orders
 WHERE status IN ('paid', 'shipped', 'delivered')
 GROUP BY 1;

-- D12 different foreign key action
ALTER TABLE sales.order_items DROP CONSTRAINT fk_order_items_order;
ALTER TABLE sales.order_items
  ADD CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES sales.orders (id) ON DELETE CASCADE;

-- D13 stricter nullability
ALTER TABLE core.users ALTER COLUMN phone SET NOT NULL;

-- D14 different default
ALTER TABLE core.tenants ALTER COLUMN plan_tier SET DEFAULT 'pro';

-- D16 renamed column
ALTER TABLE sales.shipments RENAME COLUMN tracking_number TO tracking_no;

-- D17 grants only in prod
GRANT SELECT ON billing.credit_notes TO app_readonly;
