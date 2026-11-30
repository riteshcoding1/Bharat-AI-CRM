ALTER TABLE workspace_customers
  ADD COLUMN IF NOT EXISTS customer_type TEXT NOT NULL DEFAULT 'individual',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE workspace_customers
  ALTER COLUMN preferred_channel SET DEFAULT 'whatsapp';

ALTER TABLE workspace_reminders
  ALTER COLUMN channel SET DEFAULT 'whatsapp';

ALTER TABLE workspace_reminders
  ADD COLUMN IF NOT EXISTS invoice_id TEXT,
  ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS handoff_opened_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ;

ALTER TABLE workspace_activity
  ADD COLUMN IF NOT EXISTS customer_id TEXT,
  ADD COLUMN IF NOT EXISTS invoice_id TEXT,
  ADD COLUMN IF NOT EXISTS reminder_id TEXT;

CREATE TABLE IF NOT EXISTS workspace_invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES workspace_customers(id) ON DELETE CASCADE,
  invoice_date DATE NOT NULL,
  due_date DATE NOT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(items) = 'array'),
  payment_promises JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(payment_promises) = 'array'),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS workspace_invoices_customer_idx ON workspace_invoices(customer_id);
CREATE INDEX IF NOT EXISTS workspace_invoices_due_date_idx ON workspace_invoices(due_date);

CREATE TABLE IF NOT EXISTS workspace_payments (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES workspace_invoices(id) ON DELETE CASCADE,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_date DATE NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash',
  reference TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS workspace_payments_invoice_idx ON workspace_payments(invoice_id);
CREATE INDEX IF NOT EXISTS workspace_reminders_invoice_idx ON workspace_reminders(invoice_id, created_at DESC);
CREATE INDEX IF NOT EXISTS workspace_reminders_customer_idx ON workspace_reminders(customer_id, created_at DESC);

-- Preserve existing demo balances as clearly labelled opening-balance invoices.
-- They can be replaced with the customer's actual invoice details later.
INSERT INTO workspace_invoices
  (id, invoice_number, customer_id, invoice_date, due_date, items, payment_promises, notes, created_at, updated_at)
SELECT
  'legacy-inv-' || c.id,
  COALESCE(NULLIF(c.open_invoice, ''), 'LEGACY-' || c.id),
  c.id,
  c.created_at::date,
  COALESCE(c.last_contacted_at::date, CURRENT_DATE),
  jsonb_build_array(jsonb_build_object(
    'itemId', 'legacy-item-' || c.id,
    'name', 'Opening outstanding balance',
    'quantity', 1,
    'unitPrice', c.open_balance,
    'lineTotal', c.open_balance
  )),
  '[]'::jsonb,
  'Migrated from the previous customer balance field. Confirm the original invoice details before sending a reminder.',
  c.created_at,
  NOW()
FROM workspace_customers c
WHERE c.open_balance > 0
ON CONFLICT (invoice_number) DO NOTHING;

-- The invoice/payment ledger is now the source of truth for customer balances.
UPDATE workspace_customers SET open_balance = 0, open_invoice = NULL, status = CASE WHEN status='needs_followup' THEN 'active' ELSE status END;
UPDATE workspace_settings SET default_channel='whatsapp', timezone='Asia/Kolkata', voice_language='hi-IN' WHERE id='default';