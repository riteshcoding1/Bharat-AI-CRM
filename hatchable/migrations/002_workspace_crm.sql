CREATE TABLE IF NOT EXISTS workspace_customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  preferred_channel TEXT NOT NULL DEFAULT 'email',
  status TEXT NOT NULL DEFAULT 'active',
  open_invoice TEXT,
  open_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  last_contacted_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workspace_reminders (
  id TEXT PRIMARY KEY,
  customer_id TEXT,
  customer_name TEXT NOT NULL,
  recipient_contact TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email',
  subject TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  scheduled_for TIMESTAMPTZ NOT NULL,
  scheduled_label TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'scheduled',
  source_command TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workspace_activity (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL DEFAULT '',
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workspace_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  workspace_name TEXT NOT NULL DEFAULT 'Acme Studio',
  sender_name TEXT NOT NULL DEFAULT 'Ritesh',
  sender_email TEXT NOT NULL DEFAULT 'ritesh@example.com',
  default_channel TEXT NOT NULL DEFAULT 'email',
  tone TEXT NOT NULL DEFAULT 'concise',
  default_send_time TEXT NOT NULL DEFAULT '09:00',
  timezone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
  require_approval BOOLEAN NOT NULL DEFAULT TRUE,
  skip_weekends BOOLEAN NOT NULL DEFAULT TRUE,
  voice_language TEXT NOT NULL DEFAULT 'en-US',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO workspace_customers
(id, name, company, email, phone, preferred_channel, status, open_invoice, open_balance, last_contacted_at, notes, created_at)
VALUES
('cust-sarah','Sarah Chen','Meridian Labs','sarah@example.com','+1 (415) 555-0142','email','needs_followup','#1042',4200,NOW() - INTERVAL '3 days','Head of Operations. Prefers concise morning email reminders with invoice numbers.',NOW() - INTERVAL '94 days'),
('cust-marcus','Marcus Vance','Kestrel Freight','mvance@example.com','+1 (312) 555-0194','email','needs_followup','#1038',6850,NOW() - INTERVAL '5 days','Annual contract renews next month. Reviewing seat expansion for 12 dispatchers.',NOW() - INTERVAL '120 days'),
('cust-priya','Priya Patel','Northstar Health','priya@example.com','+1 (212) 555-0188','sms','active',NULL,0,NOW() - INTERVAL '18 hours','Responds fastest to brief afternoon SMS check-ins.',NOW() - INTERVAL '62 days'),
('cust-david','David Kim','Alder Architecture','dkim@example.com','+1 (206) 555-0126','email','active','#1049',1950,NOW() - INTERVAL '2 days','Completing Q4 team onboarding. Weekly Monday review cadence.',NOW() - INTERVAL '45 days'),
('cust-elena','Elena Rostova','Vellum Studio','elena@example.com','+1 (646) 555-0173','email','active',NULL,0,NOW() - INTERVAL '6 days','All invoices current. Interested in quarterly usage summaries.',NOW() - INTERVAL '150 days'),
('cust-thomas','Thomas Lindqvist','Boreal Energy','thomas@example.com','+46 8 555 0140','email','inactive',NULL,0,NOW() - INTERVAL '39 days','Paused until Q1 infrastructure rollout.',NOW() - INTERVAL '210 days')
ON CONFLICT (id) DO NOTHING;

INSERT INTO workspace_reminders
(id, customer_id, customer_name, recipient_contact, channel, subject, message, scheduled_for, scheduled_label, status, source_command, created_at, updated_at)
VALUES
('rem-1','cust-marcus','Marcus Vance','mvance@example.com','email','Upcoming renewal for Kestrel Freight',
'Hi Marcus,

Checking in ahead of your upcoming annual renewal to make sure everything is on track. Let me know if you want to review the 12-seat adjustment this week.

Best,
Ritesh',
(date_trunc('day', NOW()) + INTERVAL '1 day 9 hours'),'Tomorrow, 9:00 AM','scheduled',
'Send a renewal follow-up to Marcus Vance tomorrow at 9 AM',NOW() - INTERVAL '4 hours',NOW() - INTERVAL '4 hours'),
('rem-2','cust-david','David Kim','dkim@example.com','email','Onboarding review — Alder Architecture',
'Hi David,

Looking forward to our Q4 onboarding review. Reply if there are specific team workflows you would like us to walk through first.

Best,
Ritesh',
(date_trunc('day', NOW()) + INTERVAL '2 days 10 hours 30 minutes'),'Sun, 10:30 AM','scheduled',
'Remind David Kim about the onboarding review in two days at 10:30 AM',NOW() - INTERVAL '8 hours',NOW() - INTERVAL '8 hours'),
('rem-3','cust-priya','Priya Patel','+1 (212) 555-0188','sms','Quick check-in',
'Hi Priya, checking in to see how the new scheduling flow is working for your clinic team. Let me know if anything needs adjustment. — Ritesh',
NOW() - INTERVAL '18 hours','Nov 26, 7:59 PM','sent',
'Send a quick check-in SMS to Priya Patel',NOW() - INTERVAL '22 hours',NOW() - INTERVAL '18 hours'),
('rem-4','cust-elena','Elena Rostova','elena@example.com','email','Quarterly usage summary — Vellum Studio',
'Hi Elena,

Sharing a quick note that your Q3 usage summary is ready in your billing portal. Reach out anytime if you have questions.

Best,
Ritesh',
NOW() - INTERVAL '2 days','Nov 25, 1:59 PM','sent',
'Email Elena Rostova that her Q3 usage summary is ready',NOW() - INTERVAL '3 days',NOW() - INTERVAL '2 days'),
('rem-5','cust-sarah','Sarah Chen','sarah@example.com','email','Reminder: Invoice #1042 · Meridian Labs',
'Hi Sarah,

Quick reminder regarding invoice #1042 ($4,200). Please reply if you need a fresh payment link or updated PO reference.

Best,
Ritesh',
(date_trunc('day', NOW()) + INTERVAL '3 days 15 hours'),'Mon, 3:00 PM','draft',
'Draft an invoice #1042 reminder for Sarah Chen',NOW() - INTERVAL '1 day',NOW() - INTERVAL '1 day'),
('rem-6','cust-thomas','Thomas Lindqvist','thomas@example.com','email','Q4 rollout check-in',
'Hi Thomas,

Following up on the Q4 rollout timeline before we pause reminders until January.

Best,
Ritesh',
NOW() - INTERVAL '5 days','Nov 22, 1:59 PM','cancelled',
NULL,NOW() - INTERVAL '7 days',NOW() - INTERVAL '5 days')
ON CONFLICT (id) DO NOTHING;

INSERT INTO workspace_activity (id, category, title, detail, actor, timestamp)
VALUES
('act-seed-1','voice','Voice command processed','"Remind Sarah Chen about invoice #1042 tomorrow at 9 AM" → prepared EMAIL for Sarah Chen','Voice Agent',NOW() - INTERVAL '2 hours'),
('act-1','reminder','Scheduled reminder for Marcus Vance','Email · Upcoming renewal for Kestrel Freight · Tomorrow, 9:00 AM','Ritesh',NOW() - INTERVAL '4 hours'),
('act-2','voice','Voice command processed','"Send a renewal follow-up to Marcus Vance tomorrow at 9 AM"','Voice Agent',NOW() - INTERVAL '4 hours'),
('act-3','reminder','Scheduled reminder for David Kim','Email · Onboarding review — Alder Architecture','Ritesh',NOW() - INTERVAL '8 hours'),
('act-4','reminder','Demo SMS status recorded for Priya Patel','+1 (212) 555-0188 · Quick check-in · No SMS was actually sent','Bharat AI CRM',NOW() - INTERVAL '18 hours'),
('act-5','customer','Updated invoice reference for Sarah Chen','Attached open invoice #1042 ($4,200) to Meridian Labs','Ritesh',NOW() - INTERVAL '1 day'),
('act-6','reminder','Demo email status recorded for Elena Rostova','elena@example.com · Quarterly usage summary · No email was actually sent','Bharat AI CRM',NOW() - INTERVAL '2 days')
ON CONFLICT (id) DO NOTHING;

INSERT INTO workspace_settings
(id, workspace_name, sender_name, sender_email, default_channel, tone, default_send_time, timezone, require_approval, skip_weekends, voice_language)
VALUES
('default','Acme Studio','Ritesh','ritesh@example.com','email','concise','09:00','America/Los_Angeles',TRUE,TRUE,'en-US')
ON CONFLICT (id) DO NOTHING;