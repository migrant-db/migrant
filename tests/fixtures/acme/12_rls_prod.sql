-- acme_prod row level security. Compare with 13_rls_dev.sql.

CREATE POLICY tenants_public_directory ON core.tenants FOR SELECT TO app_readonly
  USING (deleted_at IS NULL);

CREATE POLICY users_self_update ON core.users FOR UPDATE
  USING (id = nullif(current_setting('app.user_id', true), '')::bigint)
  WITH CHECK (id = nullif(current_setting('app.user_id', true), '')::bigint
              AND tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY api_keys_owner ON core.api_keys
  USING (user_id = nullif(current_setting('app.user_id', true), '')::bigint);

CREATE POLICY subscriptions_active_guard ON billing.subscriptions AS RESTRICTIVE
  USING (status = 'active');

CREATE POLICY invoices_tenant_isolation ON billing.invoices
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE billing.invoices FORCE ROW LEVEL SECURITY;

ALTER TABLE billing.payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY customers_support_read ON sales.customers FOR SELECT
  USING (current_setting('app.support', true) = 'on');

CREATE POLICY order_items_visibility ON sales.order_items
  USING (EXISTS (SELECT 1 FROM sales.orders o
                  WHERE o.id = order_items.order_id
                    AND o.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
         AND (unit_price >= 0 OR current_setting('app.support', true) = 'on'));

CREATE POLICY shipments_via_order ON sales.shipments
  USING (EXISTS (SELECT 1 FROM sales.orders o
                  WHERE o.id = shipments.order_id
                    AND o.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid));

ALTER VIEW analytics.v_tenant_health SET (security_invoker = true);
