import type {
  ActivityItem,
  BootstrapPayload,
  Customer,
  PreparedReminderDraft,
  Reminder,
  WorkspaceSettings,
} from '../types';
import {
  formatScheduleLabel,
  prepareReminderFromCommand,
  validateCustomerInput,
  validateReminderInput,
  type CustomerInput,
  type ReminderInput,
} from './voiceAgent';

const STORAGE_KEY = 'whisperflow_workspace_v1';

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createInitialSeedData(): BootstrapPayload {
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

let memoryStore: BootstrapPayload | null = null;

function readStore(): BootstrapPayload {
  if (memoryStore) return memoryStore;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BootstrapPayload;
      if (parsed && Array.isArray(parsed.customers) && Array.isArray(parsed.reminders)) {
        memoryStore = parsed;
        return parsed;
      }
    }
  } catch {
    // localStorage unavailable in restricted iframe; fall back to in-memory store
  }
  const seeded = createInitialSeedData();
  writeStore(seeded);
  return seeded;
}

function writeStore(next: BootstrapPayload): void {
  memoryStore = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota or iframe sandbox restrictions
  }
}

function addActivity(
  db: BootstrapPayload,
  category: ActivityItem['category'],
  title: string,
  detail: string,
  actor = db.settings.senderName || 'Ritesh'
): ActivityItem {
  const item: ActivityItem = {
    id: createId('act'),
    category,
    title,
    detail,
    actor,
    timestamp: new Date().toISOString(),
  };
  db.activity = [item, ...db.activity].slice(0, 120);
  return item;
}

export const localStore = {
  syncFromServer(payload: BootstrapPayload): void {
    writeStore(payload);
  },

  bootstrap(): BootstrapPayload {
    return readStore();
  },

  prepareAgentDraft(command: string): { draft: PreparedReminderDraft; activity: ActivityItem } {
    const trimmed = command.trim();
    if (!trimmed) throw new Error('Please provide a voice or text command.');
    const db = readStore();
    const draft = prepareReminderFromCommand(
      trimmed,
      db.customers,
      db.reminders,
      db.settings,
      new Date()
    );
    const activity = addActivity(
      db,
      'voice',
      'Voice command processed',
      `"${trimmed}" → prepared ${draft.channel.toUpperCase()} for ${draft.customerName}`,
      'Voice Agent'
    );
    writeStore(db);
    return { draft, activity };
  },

  createCustomer(input: CustomerInput): { customer: Customer; activity: ActivityItem } {
    const errors = validateCustomerInput(input);
    if (Object.keys(errors).length > 0) {
      throw new Error(Object.values(errors)[0]);
    }
    const db = readStore();
    const nowIso = new Date().toISOString();
    const customer: Customer = {
      id: createId('cust'),
      name: input.name.trim(),
      company: input.company.trim(),
      email: input.email.trim(),
      phone: (input.phone ?? '').trim(),
      preferredChannel: input.preferredChannel === 'sms' ? 'sms' : 'email',
      status: input.status,
      openInvoice: input.openInvoice?.trim() || undefined,
      openBalance: Number(input.openBalance) || 0,
      lastContactedAt: nowIso,
      notes: (input.notes ?? '').trim(),
      createdAt: nowIso,
    };
    db.customers = [customer, ...db.customers];
    const activity = addActivity(
      db,
      'customer',
      `Added customer ${customer.name}`,
      `${customer.company} · ${customer.email}`
    );
    writeStore(db);
    return { customer, activity };
  },

  updateCustomer(
    id: string,
    input: Partial<CustomerInput>
  ): { customer: Customer; activity: ActivityItem } {
    const db = readStore();
    const idx = db.customers.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Customer not found.');
    const merged = { ...db.customers[idx], ...input };
    const errors = validateCustomerInput(merged);
    if (Object.keys(errors).length > 0) {
      throw new Error(Object.values(errors)[0]);
    }
    const updated: Customer = {
      ...db.customers[idx],
      name: merged.name.trim(),
      company: merged.company.trim(),
      email: merged.email.trim(),
      phone: (merged.phone ?? '').trim(),
      preferredChannel: merged.preferredChannel === 'sms' ? 'sms' : 'email',
      status: merged.status,
      openInvoice: merged.openInvoice?.trim() || undefined,
      openBalance: Number(merged.openBalance) || 0,
      notes: (merged.notes ?? '').trim(),
    };
    db.customers[idx] = updated;
    const activity = addActivity(
      db,
      'customer',
      `Updated customer ${updated.name}`,
      `${updated.company} · ${updated.email}`
    );
    writeStore(db);
    return { customer: updated, activity };
  },

  deleteCustomer(id: string): { deletedId: string; activity: ActivityItem } {
    const db = readStore();
    const idx = db.customers.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Customer not found.');
    const [removed] = db.customers.splice(idx, 1);
    const activity = addActivity(
      db,
      'customer',
      `Removed customer ${removed.name}`,
      `${removed.company} removed from directory`
    );
    writeStore(db);
    return { deletedId: removed.id, activity };
  },

  createReminder(input: ReminderInput): { reminder: Reminder; activity: ActivityItem } {
    const errors = validateReminderInput(input);
    if (Object.keys(errors).length > 0) {
      throw new Error(Object.values(errors)[0]);
    }
    const db = readStore();
    const nowIso = new Date().toISOString();
    const scheduledDate = new Date(input.scheduledFor);
    const status = input.status ?? 'scheduled';
    const reminder: Reminder = {
      id: createId('rem'),
      customerId: input.customerId ?? null,
      customerName: input.customerName.trim(),
      recipientContact: input.recipientContact.trim(),
      channel: input.channel === 'sms' ? 'sms' : 'email',
      subject: input.subject.trim() || 'Customer reminder',
      message: input.message.trim(),
      scheduledFor: scheduledDate.toISOString(),
      scheduledLabel:
        input.scheduledLabel?.trim() || formatScheduleLabel(scheduledDate, new Date()),
      status,
      sourceCommand: input.sourceCommand?.trim(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.reminders = [reminder, ...db.reminders];
    if (reminder.customerId) {
      const cust = db.customers.find((c) => c.id === reminder.customerId);
      if (cust) cust.lastContactedAt = nowIso;
    }
    const actionVerb =
      status === 'sent'
        ? 'Sent reminder to'
        : status === 'draft'
          ? 'Saved draft for'
          : 'Scheduled reminder for';
    const activity = addActivity(
      db,
      'reminder',
      `${actionVerb} ${reminder.customerName}`,
      `${reminder.channel === 'email' ? 'Email' : 'SMS'} · ${reminder.subject} · ${reminder.scheduledLabel}`
    );
    writeStore(db);
    return { reminder, activity };
  },

  updateReminder(
    id: string,
    input: Partial<ReminderInput>
  ): { reminder: Reminder; activity: ActivityItem } {
    const db = readStore();
    const idx = db.reminders.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error('Reminder not found.');
    const existing = db.reminders[idx];
    const merged = { ...existing, ...input };
    const errors = validateReminderInput(merged);
    if (Object.keys(errors).length > 0) {
      throw new Error(Object.values(errors)[0]);
    }
    const scheduledDate = new Date(merged.scheduledFor);
    const updated: Reminder = {
      ...existing,
      customerName: merged.customerName.trim(),
      recipientContact: merged.recipientContact.trim(),
      channel: merged.channel === 'sms' ? 'sms' : 'email',
      subject: merged.subject.trim() || existing.subject,
      message: merged.message.trim(),
      scheduledFor: scheduledDate.toISOString(),
      scheduledLabel: formatScheduleLabel(scheduledDate, new Date()),
      status: merged.status ?? existing.status,
      updatedAt: new Date().toISOString(),
    };
    db.reminders[idx] = updated;
    let title = `Updated reminder for ${updated.customerName}`;
    if (existing.status !== 'sent' && updated.status === 'sent') {
      title = `Delivered ${updated.channel === 'email' ? 'email' : 'SMS'} to ${updated.customerName}`;
    } else if (existing.status !== 'cancelled' && updated.status === 'cancelled') {
      title = `Cancelled reminder for ${updated.customerName}`;
    }
    const activity = addActivity(
      db,
      'reminder',
      title,
      `${updated.channel === 'email' ? 'Email' : 'SMS'} · ${updated.subject}`
    );
    writeStore(db);
    return { reminder: updated, activity };
  },

  deleteReminder(id: string): { deletedId: string; activity: ActivityItem } {
    const db = readStore();
    const idx = db.reminders.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error('Reminder not found.');
    const [removed] = db.reminders.splice(idx, 1);
    const activity = addActivity(
      db,
      'reminder',
      `Deleted reminder for ${removed.customerName}`,
      removed.subject
    );
    writeStore(db);
    return { deletedId: removed.id, activity };
  },

  updateSettings(settings: WorkspaceSettings): {
    settings: WorkspaceSettings;
    activity: ActivityItem;
  } {
    const db = readStore();
    db.settings = { ...settings };
    const activity = addActivity(
      db,
      'settings',
      'Updated workspace settings',
      `Default channel: ${db.settings.defaultChannel.toUpperCase()} · Tone: ${db.settings.tone}`
    );
    writeStore(db);
    return { settings: db.settings, activity };
  },
};
