-- Deterministic seed data shared by both environments.
SELECT setseed(0.42);

INSERT INTO core.tenants (slug, name, plan_tier) VALUES
  ('acme-corp', 'Acme Corporation', 'enterprise'),
  ('globex',    'Globex',           'pro'),
  ('hooli',     'Hooli',            'pro'),
  ('initech',   'Initech',          'free'),
  ('umbrella',  'Umbrella Corp',    'enterprise');

INSERT INTO core.roles (name, description) VALUES
  ('admin',   'Full access'),
  ('billing', 'Manage invoices'),
  ('support', 'Read-only plus impersonation'),
  ('viewer',  'Read-only');

WITH t AS (SELECT array_agg(id ORDER BY slug) AS ids FROM core.tenants)
INSERT INTO core.users (tenant_id, email, full_name, phone, status, last_login_at)
SELECT t.ids[1 + g % 5],
       'user' || g || '@example.com',
       'User ' || g,
       '+1555' || lpad(g::text, 7, '0'),
       (ARRAY['active', 'active', 'active', 'invited', 'suspended'])[1 + g % 5]::core.user_status,
       now() - (random() * 90 || ' days')::interval
  FROM t, generate_series(1, 200) AS g;

INSERT INTO core.user_roles (user_id, role_id)
SELECT u.id, 1 + (u.id % 4)::int FROM core.users u;

INSERT INTO core.api_keys (user_id, key_hash, prefix, scopes)
SELECT u.id,
       digest(random()::text, 'sha256'),
       substr(md5(u.id::text), 1, 8),
       ARRAY['read', 'write']
  FROM core.users u
 WHERE u.id % 4 = 0;

INSERT INTO billing.plans (code, name, monthly_price, features) VALUES
  ('free',       'Free',       0,      '{"seats": 3}'),
  ('pro',        'Pro',        49.00,  '{"seats": 25, "sso": false}'),
  ('enterprise', 'Enterprise', 499.00, '{"seats": 1000, "sso": true}');

INSERT INTO billing.subscriptions (tenant_id, plan_code, period)
SELECT id, plan_tier, tstzrange(now() - interval '1 year', NULL) FROM core.tenants;

WITH gen AS (
  SELECT s.tenant_id,
         s.id AS subscription_id,
         g,
         round((50 + random() * 950)::numeric, 2) AS amt,
         (ARRAY['draft', 'open', 'paid', 'paid', 'void'])[1 + floor(random() * 5)::int]::billing.invoice_status AS st
    FROM billing.subscriptions s, generate_series(1, 20) AS g
)
INSERT INTO billing.invoices (tenant_id, subscription_id, number, issued_at, due_at, subtotal, total, status)
SELECT tenant_id,
       subscription_id,
       'INV-' || lpad((row_number() OVER (ORDER BY tenant_id, g))::text, 6, '0'),
       current_date - g * 7,
       current_date - g * 7 + 30,
       amt, amt, st
  FROM gen;

INSERT INTO billing.invoice_items (invoice_id, description, quantity, unit_price)
SELECT i.id, 'Line ' || n, 1 + floor(random() * 10)::int, round((5 + random() * 95)::numeric, 2)
  FROM billing.invoices i, generate_series(1, 2) AS n;

INSERT INTO billing.payments (invoice_id, amount, method, provider_ref)
SELECT i.id, i.total, (ARRAY['card', 'ach', 'wire'])[1 + (i.id % 3)::int], 'pay_' || i.id
  FROM billing.invoices i
 WHERE i.status = 'paid';

INSERT INTO catalog.categories (parent_id, name, slug) VALUES
  (NULL, 'Hardware',    'hardware'),
  (NULL, 'Software',    'software'),
  (NULL, 'Services',    'services'),
  (NULL, 'Accessories', 'accessories'),
  (1, 'Laptops',   'laptops'),
  (1, 'Monitors',  'monitors'),
  (2, 'Licenses',  'licenses'),
  (2, 'Plugins',   'plugins'),
  (3, 'Support',   'support'),
  (3, 'Training',  'training'),
  (4, 'Cables',    'cables'),
  (4, 'Bags',      'bags');

INSERT INTO catalog.products (sku, name, description, price, attrs, tags)
SELECT 'SKU-' || lpad(g::text, 5, '0'),
       'Product ' || g,
       'Description for product ' || g,
       round((5 + random() * 495)::numeric, 2),
       jsonb_build_object(
         'brand', (ARRAY['Acme', 'Globex', 'Initech', 'Umbrella'])[1 + g % 4],
         'weight_kg', round((random() * 20)::numeric, 2)
       ),
       ARRAY[(ARRAY['new', 'sale', 'popular', 'eco'])[1 + g % 4]]
  FROM generate_series(1, 500) AS g;

INSERT INTO catalog.product_categories (product_id, category_id)
SELECT p.id, 1 + (p.id % 12)::int FROM catalog.products p;

INSERT INTO catalog.inventory (product_id, warehouse_code, on_hand, reserved)
SELECT p.id, w.code, w.on_hand, floor(random() * w.on_hand / 2)::int
  FROM catalog.products p,
       LATERAL (SELECT code, floor(random() * 200)::int + 10 AS on_hand
                  FROM (VALUES ('EU-1'), ('US-1')) AS v(code)) w;

WITH t AS (SELECT array_agg(id ORDER BY slug) AS ids FROM core.tenants)
INSERT INTO sales.customers (tenant_id, email, name, billing_address, shipping_address)
SELECT t.ids[1 + g % 5],
       'customer' || g || '@shop.example',
       'Customer ' || g,
       ROW('1 Main St', NULL, 'Berlin', NULL, '10115', 'DE')::core.address_t,
       ROW(g || ' Side Rd', NULL, 'Paris', NULL, '75001', 'FR')::core.address_t
  FROM t, generate_series(1, 300) AS g;

INSERT INTO sales.orders (tenant_id, customer_id, status, placed_at)
SELECT c.tenant_id,
       c.id,
       (ARRAY['pending', 'paid', 'shipped', 'delivered', 'cancelled'])[1 + floor(random() * 5)::int]::sales.order_status,
       now() - (random() * 180 || ' days')::interval
  FROM sales.customers c, generate_series(1, 7) AS g;

INSERT INTO sales.order_items (order_id, product_id, quantity, unit_price)
SELECT o.id, p.id, 1 + floor(random() * 4)::int, p.price
  FROM sales.orders o,
       LATERAL (SELECT id, price FROM catalog.products ORDER BY random() LIMIT 1 + (o.id % 3)::int) p;

UPDATE sales.orders o SET total = sales.order_total(o.id);

INSERT INTO sales.shipments (order_id, carrier, tracking_number, shipped_at, delivered_at)
SELECT o.id,
       (ARRAY['UPS', 'DHL', 'FedEx'])[1 + (o.id % 3)::int],
       'TRK' || lpad(o.id::text, 8, '0'),
       o.placed_at + interval '1 day',
       CASE WHEN o.status = 'delivered' THEN o.placed_at + interval '4 days' END
  FROM sales.orders o
 WHERE o.status IN ('shipped', 'delivered');

INSERT INTO sales.order_notes (order_id, "order", "group", note)
SELECT o.id, 1, 'internal', 'Gift wrap requested' FROM sales.orders o WHERE o.id % 20 = 0;

INSERT INTO legacy.import_staging (raw_payload)
SELECT '{"row": ' || g || '}' FROM generate_series(1, 25) AS g;

INSERT INTO legacy."UserPrefs" ("userId", "Theme", "Locale")
SELECT g, (ARRAY['dark', 'light'])[1 + g % 2], 'en-US' FROM generate_series(1, 40) AS g;

INSERT INTO legacy.orphan_lookup (code, label) VALUES ('A', 'Alpha'), ('B', 'Bravo');

REFRESH MATERIALIZED VIEW analytics.mv_top_products;
ANALYZE;
