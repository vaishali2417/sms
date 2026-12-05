CREATE TABLE IF NOT EXISTS salons (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('Men', 'Women', 'Unisex'))
);
CREATE TABLE IF NOT EXISTS branches (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  salon_id integer NOT NULL REFERENCES salons,
  name text NOT NULL,
  UNIQUE (salon_id, name)
);
CREATE TABLE IF NOT EXISTS users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id integer REFERENCES branches,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password text NOT NULL,
  token_version integer NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT true,
  role text NOT NULL CHECK (role IN ('admin','owner','receptionist','stylist','inventory_manager','customer')),
  CHECK ((role = 'admin') = (branch_id IS NULL))
);
CREATE TABLE IF NOT EXISTS auth_codes (
  email text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('register','reset')),
  digest text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  payload jsonb,
  PRIMARY KEY (email, purpose)
);
CREATE TABLE IF NOT EXISTS customers (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id integer NOT NULL REFERENCES branches,
  user_id integer UNIQUE REFERENCES users,
  name text NOT NULL,
  email text,
  mobile text,
  gender text,
  birthday date,
  anniversary date,
  address text,
  marketing_opt_in boolean NOT NULL DEFAULT false,
  UNIQUE (branch_id, id)
);
CREATE TABLE IF NOT EXISTS services (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id integer NOT NULL REFERENCES branches,
  employee_id integer REFERENCES users,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('Men', 'Women', 'Unisex')),
  duration integer NOT NULL CHECK (duration BETWEEN 5 AND 480),
  price integer NOT NULL CHECK (price >= 0),
  tax integer NOT NULL CHECK (tax BETWEEN 0 AND 10000),
  UNIQUE (branch_id, id)
);
CREATE TABLE IF NOT EXISTS appointments (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id integer NOT NULL REFERENCES branches,
  customer_id integer NOT NULL,
  service_id integer NOT NULL,
  employee_id integer NOT NULL REFERENCES users,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL CHECK (end_at > start_at),
  source text NOT NULL CHECK (source IN ('walk_in','website','mobile','phone')),
  status text NOT NULL CHECK (status IN ('pending','confirmed','checked_in','in_progress','completed','cancelled','no_show')),
  notes text NOT NULL DEFAULT '',
  service_name text NOT NULL,
  price integer NOT NULL,
  tax integer NOT NULL,
  FOREIGN KEY (branch_id, customer_id) REFERENCES customers (branch_id, id),
  FOREIGN KEY (branch_id, service_id) REFERENCES services (branch_id, id),
  UNIQUE (branch_id, id)
);
CREATE INDEX IF NOT EXISTS appointment_slots ON appointments (employee_id, start_at, end_at);
CREATE TABLE IF NOT EXISTS invoices (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id integer NOT NULL REFERENCES branches,
  appointment_id integer NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  payment_mode text NOT NULL CHECK (payment_mode IN ('cash','upi','card','razorpay','paytm')),
  discount integer NOT NULL CHECK (discount BETWEEN 0 AND 10000),
  coupon text,
  points_redeemed integer NOT NULL DEFAULT 0,
  points_earned integer NOT NULL DEFAULT 0,
  redemption integer NOT NULL DEFAULT 0,
  subtotal integer NOT NULL,
  tax_amount integer NOT NULL,
  total integer NOT NULL,
  FOREIGN KEY (branch_id, appointment_id) REFERENCES appointments (branch_id, id)
);
CREATE TABLE IF NOT EXISTS subscriptions (
  salon_id integer PRIMARY KEY REFERENCES salons,
  plan text NOT NULL CHECK (plan IN ('Starter','Growth','Franchise')),
  status text NOT NULL CHECK (status IN ('Trial','Active','Paused'))
);
CREATE TABLE IF NOT EXISTS platform_settings (
  id integer PRIMARY KEY CHECK (id=1),
  assistant_enabled boolean NOT NULL DEFAULT true,
  campaign_simulation_enabled boolean NOT NULL DEFAULT true
);
INSERT INTO platform_settings (id) VALUES (1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS memberships (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id integer NOT NULL REFERENCES branches,
  customer_id integer NOT NULL,
  plan text NOT NULL CHECK (plan IN ('Silver','Gold','Platinum')),
  price integer NOT NULL,
  discount integer NOT NULL,
  starts_on date NOT NULL DEFAULT CURRENT_DATE,
  ends_on date NOT NULL DEFAULT (CURRENT_DATE + interval '1 year'),
  FOREIGN KEY (branch_id, customer_id) REFERENCES customers (branch_id, id)
);
CREATE TABLE IF NOT EXISTS loyalty_credits (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id integer NOT NULL REFERENCES branches,
  customer_id integer NOT NULL,
  points integer NOT NULL CHECK (points >= 0),
  expires_at date NOT NULL DEFAULT (CURRENT_DATE + interval '1 year'),
  FOREIGN KEY (branch_id, customer_id) REFERENCES customers (branch_id, id)
);
CREATE TABLE IF NOT EXISTS products (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id integer NOT NULL REFERENCES branches,
  name text NOT NULL,
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  minimum_stock integer NOT NULL CHECK (minimum_stock >= 0),
  UNIQUE (branch_id, name),
  UNIQUE (branch_id, id)
);
CREATE TABLE IF NOT EXISTS stock_movements (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id integer NOT NULL,
  product_id integer NOT NULL,
  change integer NOT NULL CHECK (change <> 0),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (branch_id, product_id) REFERENCES products (branch_id, id)
);
CREATE TABLE IF NOT EXISTS purchase_orders (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id integer NOT NULL,
  product_id integer NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  supplier text NOT NULL,
  status text NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered','received')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (branch_id, product_id) REFERENCES products (branch_id, id)
);
CREATE TABLE IF NOT EXISTS staff_profiles (
  user_id integer PRIMARY KEY REFERENCES users,
  salary integer NOT NULL DEFAULT 0,
  commission integer NOT NULL DEFAULT 0,
  incentive integer NOT NULL DEFAULT 0,
  shift_start time,
  shift_end time
);
CREATE TABLE IF NOT EXISTS attendance (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES users,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_attendance ON attendance (employee_id) WHERE ended_at IS NULL;
CREATE TABLE IF NOT EXISTS leaves (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id integer NOT NULL REFERENCES users,
  starts_on date NOT NULL,
  ends_on date NOT NULL CHECK (ends_on >= starts_on),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','declined'))
);
CREATE TABLE IF NOT EXISTS campaigns (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id integer NOT NULL REFERENCES branches,
  name text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('sms','whatsapp','email')),
  audience text NOT NULL CHECK (audience IN ('birthday','anniversary','renewal','festival')),
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, id)
);
CREATE TABLE IF NOT EXISTS outbox (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  branch_id integer NOT NULL,
  campaign_id integer NOT NULL,
  customer_id integer NOT NULL,
  destination text NOT NULL,
  simulated_at timestamptz,
  FOREIGN KEY (branch_id, campaign_id) REFERENCES campaigns (branch_id, id),
  FOREIGN KEY (branch_id, customer_id) REFERENCES customers (branch_id, id)
);
CREATE TABLE IF NOT EXISTS reviews (
  appointment_id integer PRIMARY KEY,
  branch_id integer NOT NULL,
  cleanliness integer NOT NULL CHECK (cleanliness BETWEEN 1 AND 5),
  service integer NOT NULL CHECK (service BETWEEN 1 AND 5),
  staff integer NOT NULL CHECK (staff BETWEEN 1 AND 5),
  wait integer NOT NULL CHECK (wait BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (branch_id, appointment_id) REFERENCES appointments (branch_id, id)
);
