import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  ActivityItem,
  BootstrapPayload,
  Customer,
  Reminder,
  WorkspaceSettings,
} from './src/types.ts';
import {
  formatScheduleLabel,
  prepareReminderFromCommand,
  validateCustomerInput,
  validateReminderInput,
} from './src/lib/voiceAgent.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'whisperflow.json');

interface DatabaseState extends BootstrapPayload {}

function createSeedData(): DatabaseState {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 60 * 60 * 1000).toISOString();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000).toISOString();
  const tomorrowAt = (hour: number, minute = 0) => {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, hour, minute, 0, 0);
    return dt.toISOString();
  };
  const daysFromNowAt = (days: number, hour: number, minute = 0) => {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, minute, 0, 0);
    return dt.toISOString();
  };

  const customers: Customer[] = [
    {
      id: 'cust-sarah',
      name: 'Sarah Chen',
      company: 'Meridian Labs',
      email: 'sarah@meridianlabs.io',
      phone: '+1 (415) 555-0142',
      preferredChannel: 'email',
      status: 'needs_followup',
      openInvoice: '#1042',
      openBalance: 4200,
      lastContactedAt: daysAgo(3),
      notes: 'Head of Operations. Prefers concise morning email reminders with invoice numbers.',
      createdAt: daysAgo(94),
    },
    {
      id: 'cust-marcus',
      name: 'Marcus Vance',
      company: 'Kestrel Freight',
      email: 'mvance@kestrelfreight.com',
      phone: '+1 (312) 555-0194',
      preferredChannel: 'email',
      status: 'needs_followup',
      openInvoice: '#1038',
      openBalance: 6850,
      lastContactedAt: daysAgo(5),
      notes: 'Annual contract renews next month. Reviewing seat expansion for 12 dispatchers.',
      createdAt: daysAgo(120),
    },
    {
      id: 'cust-priya',
      name: 'Priya Patel',
      company: 'Northstar Health',
      email: 'priya@northstarhealth.org',
      phone: '+1 (212) 555-0188',
      preferredChannel: 'sms',
      status: 'active',
      openInvoice: undefined,
      openBalance: 0,
      lastContactedAt: hoursAgo(18),
      notes: 'Responds fastest to brief afternoon SMS check-ins.',
      createdAt: daysAgo(62),
    },
    {
      id: 'cust-david',
      name: 'David Kim',
      company: 'Alder Architecture',
      email: 'dkim@alderarch.co',
      phone: '+1 (206) 555-0126',
      preferredChannel: 'email',
      status: 'active',
      openInvoice: '#1049',
      openBalance: 1950,
      lastContactedAt: daysAgo(2),
      notes: 'Completing Q4 team onboarding. Weekly Monday review cadence.',
      createdAt: daysAgo(45),
    },
    {
      id: 'cust-elena',
      name: 'Elena Rostova',
      company: 'Vellum Studio',
      email: 'elena@vellumstudio.design',
      phone: '+1 (646) 555-0173',
      preferredChannel: 'email',
      status: 'active',
      openInvoice: undefined,
      openBalance: 0,
      lastContactedAt: daysAgo(6),
      notes: 'All invoices current. Interested in quarterly usage summaries.',
      createdAt: daysAgo(150),
    },
    {
      id: 'cust-thomas',
      name: 'Thomas Lindqvist',
      company: 'Boreal Energy',
      email: 'thomas@borealenergy.se',
      phone: '+46 8 555 0140',
      preferredChannel: 'email',
      status: 'inactive',
      openInvoice: undefined,
      openBalance: 0,
      lastContactedAt: daysAgo(38),
      notes: 'Paused until Q1 infrastructure rollout.',
      createdAt: daysAgo(210),
    },
  ];

  const t1 = tomorrowAt(9, 0);
  const t2 = daysFromNowAt(2, 10, 30);
  const t3 = daysFromNowAt(3, 15, 0);

  const reminders: Reminder[] = [
    {
      id: 'rem-1',
      customerId: 'cust-marcus',
      customerName: 'Marcus Vance',
      recipientContact: 'mvance@kestrelfreight.com',
      channel: 'email',
      subject: 'Upcoming renewal for Kestrel Freight',
      message:
        'Hi Marcus,\n\nChecking in ahead of your upcoming annual renewal to make sure everything is on track. Let me know if you want to review the 12-seat adjustment this week.\n\nBest,\nRitesh',
      scheduledFor: t1,
      scheduledLabel: formatScheduleLabel(new Date(t1), now),
      status: 'scheduled',
      sourceCommand: 'Send a renewal follow-up to Marcus Vance tomorrow at 9 AM',
      createdAt: hoursAgo(4),
      updatedAt: hoursAgo(4),
    },
    {
      id: 'rem-2',
      customerId: 'cust-david',
      customerName: 'David Kim',
      recipientContact: 'dkim@alderarch.co',
      channel: 'email',
      subject: 'Onboarding review — Alder Architecture',
      message:
        'Hi David,\n\nLooking forward to our Q4 onboarding review. Reply if there are specific team workflows you would like us to walk through first.\n\nBest,\nRitesh',
      scheduledFor: t2,
      scheduledLabel: formatScheduleLabel(new Date(t2), now),
      status: 'scheduled',
      sourceCommand: 'Remind David Kim about the onboarding review in two days at 10:30 AM',
      createdAt: hoursAgo(8),
      updatedAt: hoursAgo(8),
    },
    {
      id: 'rem-3',
      customerId: 'cust-priya',
      customerName: 'Priya Patel',
      recipientContact: '+1 (212) 555-0188',
      channel: 'sms',
      subject: 'Quick check-in',
      message:
        'Hi Priya, checking in to see how the new scheduling flow is working for your clinic team. Let me know if anything needs adjustment. — Ritesh',
      scheduledFor: hoursAgo(18),
      scheduledLabel: formatScheduleLabel(new Date(hoursAgo(18)), now),
      status: 'sent',
      sourceCommand: 'Send a quick check-in SMS to Priya Patel',
      createdAt: hoursAgo(22),
      updatedAt: hoursAgo(18),
    },
    {
      id: 'rem-4',
      customerId: 'cust-elena',
      customerName: 'Elena Rostova',
      recipientContact: 'elena@vellumstudio.design',
      channel: 'email',
      subject: 'Quarterly usage summary — Vellum Studio',
      message:
        'Hi Elena,\n\nSharing a quick note that your Q3 usage summary is ready in your billing portal. Reach out anytime if you have questions.\n\nBest,\nRitesh',
      scheduledFor: daysAgo(2),
      scheduledLabel: formatScheduleLabel(new Date(daysAgo(2)), now),
      status: 'sent',
      sourceCommand: 'Email Elena Rostova that her Q3 usage summary is ready',
      createdAt: daysAgo(3),
      updatedAt: daysAgo(2),
    },
    {
      id: 'rem-5',
      customerId: 'cust-sarah',
      customerName: 'Sarah Chen',
      recipientContact: 'sarah@meridianlabs.io',
      channel: 'email',
      subject: 'Reminder: Invoice #1042 · Meridian Labs',
      message:
        'Hi Sarah,\n\nQuick reminder regarding invoice #1042 ($4,200). Please reply if you need a fresh payment link or updated PO reference.\n\nBest,\nRitesh',
      scheduledFor: t3,
      scheduledLabel: formatScheduleLabel(new Date(t3), now),
      status: 'draft',
      sourceCommand: 'Draft an invoice #1042 reminder for Sarah Chen',
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      id: 'rem-6',
      customerId: 'cust-thomas',
      customerName: 'Thomas Lindqvist',
      recipientContact: 'thomas@borealenergy.se',
      channel: 'email',
      subject: 'Q4 rollout check-in',
      message:
        'Hi Thomas,\n\nFollowing up on the Q4 rollout timeline before we pause reminders until January.\n\nBest,\nRitesh',
      scheduledFor: daysAgo(5),
      scheduledLabel: formatScheduleLabel(new Date(daysAgo(5)), now),
      status: 'cancelled',
      createdAt: daysAgo(7),
      updatedAt: daysAgo(5),
    },
  ];

  const activity: ActivityItem[] = [
    {
      id: 'act-1',
      category: 'reminder',
      title: 'Scheduled reminder for Marcus Vance',
      detail: 'Email · Upcoming renewal for Kestrel Freight · Tomorrow, 9:00 AM',
      actor: 'Ritesh',
      timestamp: hoursAgo(4),
    },
    {
      id: 'act-2',
      category: 'voice',
      title: 'Voice command processed',
      detail: '"Send a renewal follow-up to Marcus Vance tomorrow at 9 AM"',
      actor: 'Voice Agent',
      timestamp: hoursAgo(4),
    },
    {
      id: 'act-3',
      category: 'reminder',
      title: 'Scheduled reminder for David Kim',
      detail: 'Email · Onboarding review — Alder Architecture',
      actor: 'Ritesh',
      timestamp: hoursAgo(8),
    },
    {
      id: 'act-4',
      category: 'reminder',
      title: 'Delivered SMS to Priya Patel',
      detail: '+1 (212) 555-0188 · Quick check-in delivered successfully',
      actor: 'Bharat AI CRM',
      timestamp: hoursAgo(18),
    },
    {
      id: 'act-5',
      category: 'customer',
      title: 'Updated invoice reference for Sarah Chen',
      detail: 'Attached open invoice #1042 ($4,200) to Meridian Labs',
      actor: 'Ritesh',
      timestamp: daysAgo(1),
    },
    {
      id: 'act-6',
      category: 'reminder',
      title: 'Delivered email to Elena Rostova',
      detail: 'elena@vellumstudio.design · Quarterly usage summary',
      actor: 'Bharat AI CRM',
      timestamp: daysAgo(2),
    },
  ];

  const settings: WorkspaceSettings = {
    workspaceName: 'Acme Studio',
    senderName: 'Ritesh',
    senderEmail: 'ritesh@acmestudio.io',
    defaultChannel: 'email',
    tone: 'concise',
    defaultSendTime: '09:00',
    timezone: 'America/Los_Angeles',
    requireApproval: true,
    skipWeekends: true,
    voiceLanguage: 'en-US',
  };

  return { customers, reminders, activity, settings };
}

function loadDatabase(): DatabaseState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseState;
      if (parsed && Array.isArray(parsed.customers) && Array.isArray(parsed.reminders)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to read database file, re-seeding:', err);
  }
  const seeded = createSeedData();
  saveDatabase(seeded);
  return seeded;
}

function saveDatabase(state: DatabaseState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(state, null, 2), 'utf-8');
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const db = loadDatabase();

  const recordActivity = (
    category: ActivityItem['category'],
    title: string,
    detail: string,
    actor = db.settings.senderName || 'Ritesh'
  ): ActivityItem => {
    const item: ActivityItem = {
      id: createId('act'),
      category,
      title,
      detail,
      actor,
      timestamp: new Date().toISOString(),
    };
    db.activity.unshift(item);
    db.activity = db.activity.slice(0, 120);
    return item;
  };

  // Bootstrap all workspace data
  app.get('/api/bootstrap', (_req, res) => {
    res.json(db);
  });

  // Voice agent prepare draft
  app.post('/api/agent/prepare', (req, res) => {
    const command = typeof req.body?.command === 'string' ? req.body.command.trim() : '';
    if (!command) {
      res.status(400).json({ error: 'Please provide a voice or text command.' });
      return;
    }

    const draft = prepareReminderFromCommand(
      command,
      db.customers,
      db.reminders,
      db.settings,
      new Date()
    );

    const activity = recordActivity(
      'voice',
      'Voice command processed',
      `"${command}" → prepared ${draft.channel.toUpperCase()} for ${draft.customerName}`,
      'Voice Agent'
    );
    saveDatabase(db);

    res.json({ draft, activity });
  });

  // Customers CRUD
  app.post('/api/customers', (req, res) => {
    const errors = validateCustomerInput(req.body ?? {});
    if (Object.keys(errors).length > 0) {
      const firstError = Object.values(errors)[0];
      res.status(400).json({ error: firstError, errors });
      return;
    }

    const nowIso = new Date().toISOString();
    const customer: Customer = {
      id: createId('cust'),
      name: String(req.body.name).trim(),
      company: String(req.body.company).trim(),
      email: String(req.body.email).trim(),
      phone: String(req.body.phone ?? '').trim(),
      preferredChannel: req.body.preferredChannel === 'sms' ? 'sms' : 'email',
      status:
        req.body.status === 'needs_followup' || req.body.status === 'inactive'
          ? req.body.status
          : 'active',
      openInvoice: req.body.openInvoice ? String(req.body.openInvoice).trim() : undefined,
      openBalance:
        typeof req.body.openBalance === 'number' && !Number.isNaN(req.body.openBalance)
          ? req.body.openBalance
          : 0,
      lastContactedAt: nowIso,
      notes: String(req.body.notes ?? '').trim(),
      createdAt: nowIso,
    };

    db.customers.unshift(customer);
    const activity = recordActivity(
      'customer',
      `Added customer ${customer.name}`,
      `${customer.company} · ${customer.email}`
    );
    saveDatabase(db);

    res.status(201).json({ customer, activity });
  });

  app.patch('/api/customers/:id', (req, res) => {
    const index = db.customers.findIndex((c) => c.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }

    const merged = { ...db.customers[index], ...req.body };
    const errors = validateCustomerInput(merged);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: Object.values(errors)[0], errors });
      return;
    }

    const updated: Customer = {
      ...db.customers[index],
      name: String(merged.name).trim(),
      company: String(merged.company).trim(),
      email: String(merged.email).trim(),
      phone: String(merged.phone ?? '').trim(),
      preferredChannel: merged.preferredChannel === 'sms' ? 'sms' : 'email',
      status:
        merged.status === 'needs_followup' || merged.status === 'inactive'
          ? merged.status
          : 'active',
      openInvoice: merged.openInvoice ? String(merged.openInvoice).trim() : undefined,
      openBalance:
        typeof merged.openBalance === 'number' && !Number.isNaN(merged.openBalance)
          ? merged.openBalance
          : 0,
      notes: String(merged.notes ?? '').trim(),
    };

    db.customers[index] = updated;
    const activity = recordActivity(
      'customer',
      `Updated customer ${updated.name}`,
      `${updated.company} · ${updated.email}`
    );
    saveDatabase(db);

    res.json({ customer: updated, activity });
  });

  app.delete('/api/customers/:id', (req, res) => {
    const index = db.customers.findIndex((c) => c.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }

    const [removed] = db.customers.splice(index, 1);
    const activity = recordActivity(
      'customer',
      `Removed customer ${removed.name}`,
      `${removed.company} removed from directory`
    );
    saveDatabase(db);

    res.json({ deletedId: removed.id, activity });
  });

  // Reminders CRUD
  app.post('/api/reminders', (req, res) => {
    const errors = validateReminderInput(req.body ?? {});
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: Object.values(errors)[0], errors });
      return;
    }

    const nowIso = new Date().toISOString();
    const scheduledDate = new Date(req.body.scheduledFor);
    const channel = req.body.channel === 'sms' ? 'sms' : 'email';
    const status =
      req.body.status === 'sent' ||
      req.body.status === 'draft' ||
      req.body.status === 'cancelled'
        ? req.body.status
        : 'scheduled';

    const reminder: Reminder = {
      id: createId('rem'),
      customerId: req.body.customerId ?? null,
      customerName: String(req.body.customerName).trim(),
      recipientContact: String(req.body.recipientContact).trim(),
      channel,
      subject: String(req.body.subject ?? '').trim() || 'Customer reminder',
      message: String(req.body.message).trim(),
      scheduledFor: scheduledDate.toISOString(),
      scheduledLabel:
        typeof req.body.scheduledLabel === 'string' && req.body.scheduledLabel.trim()
          ? req.body.scheduledLabel.trim()
          : formatScheduleLabel(scheduledDate, new Date()),
      status,
      sourceCommand: req.body.sourceCommand ? String(req.body.sourceCommand).trim() : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.reminders.unshift(reminder);

    if (reminder.customerId) {
      const cust = db.customers.find((c) => c.id === reminder.customerId);
      if (cust) {
        cust.lastContactedAt = nowIso;
      }
    }

    const actionVerb =
      status === 'sent'
        ? 'Sent reminder to'
        : status === 'draft'
          ? 'Saved draft for'
          : 'Scheduled reminder for';

    const activity = recordActivity(
      'reminder',
      `${actionVerb} ${reminder.customerName}`,
      `${channel === 'email' ? 'Email' : 'SMS'} · ${reminder.subject} · ${reminder.scheduledLabel}`
    );
    saveDatabase(db);

    res.status(201).json({ reminder, activity });
  });

  app.patch('/api/reminders/:id', (req, res) => {
    const index = db.reminders.findIndex((r) => r.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }

    const existing = db.reminders[index];
    const merged = { ...existing, ...req.body };
    const errors = validateReminderInput(merged);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: Object.values(errors)[0], errors });
      return;
    }

    const scheduledDate = new Date(merged.scheduledFor);
    const updated: Reminder = {
      ...existing,
      customerName: String(merged.customerName).trim(),
      recipientContact: String(merged.recipientContact).trim(),
      channel: merged.channel === 'sms' ? 'sms' : 'email',
      subject: String(merged.subject ?? '').trim() || existing.subject,
      message: String(merged.message).trim(),
      scheduledFor: scheduledDate.toISOString(),
      scheduledLabel: formatScheduleLabel(scheduledDate, new Date()),
      status:
        merged.status === 'sent' ||
        merged.status === 'draft' ||
        merged.status === 'cancelled' ||
        merged.status === 'scheduled'
          ? merged.status
          : existing.status,
      updatedAt: new Date().toISOString(),
    };

    db.reminders[index] = updated;

    let title = `Updated reminder for ${updated.customerName}`;
    if (existing.status !== 'sent' && updated.status === 'sent') {
      title = `Delivered ${updated.channel === 'email' ? 'email' : 'SMS'} to ${updated.customerName}`;
    } else if (existing.status !== 'cancelled' && updated.status === 'cancelled') {
      title = `Cancelled reminder for ${updated.customerName}`;
    }

    const activity = recordActivity(
      'reminder',
      title,
      `${updated.channel === 'email' ? 'Email' : 'SMS'} · ${updated.subject}`
    );
    saveDatabase(db);

    res.json({ reminder: updated, activity });
  });

  app.delete('/api/reminders/:id', (req, res) => {
    const index = db.reminders.findIndex((r) => r.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    const [removed] = db.reminders.splice(index, 1);
    const activity = recordActivity(
      'reminder',
      `Deleted reminder for ${removed.customerName}`,
      removed.subject
    );
    saveDatabase(db);

    res.json({ deletedId: removed.id, activity });
  });

  // Settings
  app.put('/api/settings', (req, res) => {
    const body = req.body ?? {};
    const senderName = String(body.senderName ?? '').trim();
    const workspaceName = String(body.workspaceName ?? '').trim();
    const senderEmail = String(body.senderEmail ?? '').trim();

    if (!workspaceName || !senderName || !senderEmail) {
      res.status(400).json({ error: 'Workspace name, sender name, and sender email are required.' });
      return;
    }

    db.settings = {
      workspaceName,
      senderName,
      senderEmail,
      defaultChannel: body.defaultChannel === 'sms' ? 'sms' : 'email',
      tone: body.tone === 'warm' || body.tone === 'formal' ? body.tone : 'concise',
      defaultSendTime: typeof body.defaultSendTime === 'string' ? body.defaultSendTime : '09:00',
      timezone: typeof body.timezone === 'string' ? body.timezone : 'America/Los_Angeles',
      requireApproval: Boolean(body.requireApproval),
      skipWeekends: Boolean(body.skipWeekends),
      voiceLanguage: typeof body.voiceLanguage === 'string' ? body.voiceLanguage : 'en-US',
    };

    const activity = recordActivity(
      'settings',
      'Updated workspace settings',
      `Default channel: ${db.settings.defaultChannel.toUpperCase()} · Tone: ${db.settings.tone}`
    );
    saveDatabase(db);

    res.json({ settings: db.settings, activity });
  });

  const distDir = path.join(__dirname, 'dist');
  const useStaticDist =
    process.env.NODE_ENV === 'production' && fs.existsSync(path.join(distDir, 'index.html'));

  if (!useStaticDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        cors: true,
        fs: { strict: false },
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const portArgIdx = process.argv.indexOf('--port');
  const cliPort =
    portArgIdx !== -1 && process.argv[portArgIdx + 1]
      ? Number(process.argv[portArgIdx + 1])
      : NaN;
  const appPort = Number(process.env.APP_PORT || process.env.DEFAULT_APP_PORT);
  const port =
    !Number.isNaN(cliPort) && cliPort > 0
      ? cliPort
      : !Number.isNaN(appPort) && appPort > 0
        ? appPort
        : 3000;

  app.listen(port, '0.0.0.0', () => {
    console.log(`Bharat AI CRM server running at http://localhost:${port}`);
  });
}

startServer();
