-- Row level security that is IDENTICAL in acme_prod and acme_dev.
-- The conflicts in here are deliberate; see DIFFERENCES.md.

-- C1: two permissive policies are ORed, so the directory policy defeats tenant isolation.
ALTER TABLE core.tenants ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenants_self ON core.tenants FOR SELECT
  USING (id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- Permissive isolation narrowed by a restrictive policy.
ALTER TABLE core.users ENABLE ROW LEVEL SECURITY;
CREATE POLICY users_tenant_isolation ON core.users
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY users_hide_deleted ON core.users AS RESTRICTIVE FOR SELECT
  USING (status <> 'deleted');
-- A user can always read their own row, whatever tenant is set.
CREATE POLICY users_self_read ON core.users FOR SELECT
  USING (id = nullif(current_setting('app.user_id', true), '')::bigint);

ALTER TABLE core.api_keys ENABLE ROW LEVEL SECURITY;

-- C2: RLS enabled with no policy at all, so everyone but the owner sees nothing.
ALTER TABLE core.user_roles ENABLE ROW LEVEL SECURITY;

-- C3: only a restrictive policy. Nothing permits any row, so everyone sees nothing.
ALTER TABLE sales.order_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY order_notes_visible_only ON sales.order_notes AS RESTRICTIVE
  USING ("group" IS DISTINCT FROM 'internal');

ALTER TABLE billing.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY subscriptions_tenant_isolation ON billing.subscriptions
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE billing.invoices ENABLE ROW LEVEL SECURITY;

ALTER TABLE billing.invoice_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY invoice_items_via_invoice ON billing.invoice_items
  USING (EXISTS (SELECT 1 FROM billing.invoices i WHERE i.id = invoice_items.invoice_id));

CREATE POLICY payments_via_invoice ON billing.payments
  USING (EXISTS (SELECT 1 FROM billing.invoices i WHERE i.id = payments.invoice_id));

ALTER TABLE sales.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.shipments ENABLE ROW LEVEL SECURITY;
