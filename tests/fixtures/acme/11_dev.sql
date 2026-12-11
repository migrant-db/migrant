-- acme_dev: the "behind" environment, plus a few things that only exist in dev.

-- D02 column only in dev
ALTER TABLE core.users ADD COLUMN beta_flags jsonb;

-- D05 table only in dev
CREATE TABLE sales.wishlists (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id bigint NOT NULL REFERENCES sales.customers (id) ON DELETE CASCADE,
  product_id  bigint NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
  added_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id, product_id)
);

INSERT INTO sales.wishlists (customer_id, product_id)
SELECT c.id, 1 + (c.id % 500) FROM sales.customers c WHERE c.id % 10 = 0;

-- D15 extension only in dev
CREATE EXTENSION IF NOT EXISTS hstore;
