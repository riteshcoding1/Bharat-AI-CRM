-- Kirana catalogue and voice-agent transaction linkage.
CREATE TABLE IF NOT EXISTS workspace_catalogue_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  aliases JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(aliases) = 'array'),
  category TEXT NOT NULL DEFAULT 'general',
  unit TEXT NOT NULL DEFAULT 'piece',
  unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS workspace_catalogue_items_name_idx ON workspace_catalogue_items (lower(name));
ALTER TABLE workspace_invoices ADD COLUMN IF NOT EXISTS source_command_id UUID UNIQUE REFERENCES commands(id) ON DELETE SET NULL;

INSERT INTO workspace_catalogue_items (id, name, aliases, category, unit, unit_price)
VALUES ('kirana-rice','Rice','["chawal","rice","basmati chawal","sona masoori"]'::jsonb,'grains','kg',50)
ON CONFLICT (id) DO NOTHING;
INSERT INTO workspace_catalogue_items (id, name, aliases, category, unit, unit_price)
VALUES ('kirana-oil','Cooking oil','["tel","cooking oil","edible oil","sunflower oil"]'::jsonb,'grocery','litre',150)
ON CONFLICT (id) DO NOTHING;
INSERT INTO workspace_catalogue_items (id, name, aliases, category, unit, unit_price)
VALUES ('kirana-sugar','Sugar','["chini","sugar"]'::jsonb,'grocery','kg',45)
ON CONFLICT (id) DO NOTHING;
INSERT INTO workspace_catalogue_items (id, name, aliases, category, unit, unit_price)
VALUES ('kirana-milk','Milk','["doodh","milk"]'::jsonb,'dairy','litre',60)
ON CONFLICT (id) DO NOTHING;

INSERT INTO workspace_customers
(id, customer_type, name, company, email, phone, preferred_channel, status, notes, created_at, updated_at)
VALUES ('kirana-rahul','individual','Rahul Sharma','','','+91 90000 00001','whatsapp','active','Kirana demo customer',NOW(),NOW())
ON CONFLICT (id) DO NOTHING;
INSERT INTO workspace_customers
(id, customer_type, name, company, email, phone, preferred_channel, status, notes, created_at, updated_at)
VALUES ('kirana-sita','individual','Sita Verma','','','+91 90000 00002','whatsapp','active','Kirana demo customer',NOW(),NOW())
ON CONFLICT (id) DO NOTHING;

INSERT INTO workspace_invoices
(id, invoice_number, customer_id, invoice_date, due_date, items, payment_promises, notes, created_at, updated_at)
VALUES (
  'kirana-opening-rahul','KIR-OPEN-RAHUL','kirana-rahul',CURRENT_DATE,CURRENT_DATE,
  '[{"itemId":"opening-rahul","name":"Opening outstanding balance","quantity":1,"unitPrice":2500,"lineTotal":2500}]'::jsonb,
  '[]'::jsonb,'Demo opening balance; existing udhaari before using Bharat AI CRM.',NOW(),NOW()
)
ON CONFLICT (id) DO NOTHING;