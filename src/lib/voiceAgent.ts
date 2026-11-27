import type {
  Customer,
  DeliveryChannel,
  MessageTone,
  PreparedReminderDraft,
  Reminder,
  WorkspaceSettings,
} from '../types';

export interface CustomerInput {
  name: string;
  company: string;
  email: string;
  phone: string;
  preferredChannel: DeliveryChannel;
  status: 'active' | 'needs_followup' | 'inactive';
  openInvoice?: string;
  openBalance?: number;
  notes: string;
}

export interface ReminderInput {
  customerId: string | null;
  customerName: string;
  recipientContact: string;
  channel: DeliveryChannel;
  subject: string;
  message: string;
  scheduledFor: string;
  scheduledLabel?: string;
  status?: 'scheduled' | 'sent' | 'draft' | 'cancelled';
  sourceCommand?: string;
}

export function validateCustomerInput(input: Partial<CustomerInput>): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = (input.name ?? '').trim();
  const company = (input.company ?? '').trim();
  const email = (input.email ?? '').trim();
  const phone = (input.phone ?? '').trim();

  if (!name) {
    errors.name = 'Customer name is required.';
  }
  if (!company) {
    errors.company = 'Company name is required.';
  }
  if (!email) {
    errors.email = 'Email address is required.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (input.preferredChannel === 'sms' && !phone) {
    errors.phone = 'Phone number is required when SMS is preferred.';
  }
  if (input.openBalance !== undefined && (Number.isNaN(input.openBalance) || input.openBalance < 0)) {
    errors.openBalance = 'Open balance cannot be negative.';
  }

  return errors;
}

export function validateReminderInput(input: Partial<ReminderInput>): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!(input.customerName ?? '').trim()) {
    errors.customerName = 'Recipient name is required.';
  }
  if (!(input.recipientContact ?? '').trim()) {
    errors.recipientContact = 'Recipient email or phone is required.';
  }
  if (!(input.message ?? '').trim()) {
    errors.message = 'Reminder message cannot be empty.';
  }
  if (input.channel === 'email' && !(input.subject ?? '').trim()) {
    errors.subject = 'Email subject is required.';
  }
  if (!(input.scheduledFor ?? '').trim() || Number.isNaN(Date.parse(input.scheduledFor ?? ''))) {
    errors.scheduledFor = 'Choose a valid scheduled date and time.';
  }
  return errors;
}

export function matchCustomerFromCommand(command: string, customers: Customer[]): Customer | null {
  const lower = command.toLowerCase();

  // 1. Exact full name match
  for (const customer of customers) {
    if (lower.includes(customer.name.toLowerCase())) {
      return customer;
    }
  }

  // 2. Company name match
  for (const customer of customers) {
    if (customer.company && lower.includes(customer.company.toLowerCase())) {
      return customer;
    }
  }

  // 3. First or last name token match (minimum 3 characters to avoid noise)
  for (const customer of customers) {
    const tokens = customer.name
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    if (tokens.some((token) => new RegExp(`\\b${escapeRegExp(token)}\\b`, 'i').test(command))) {
      return customer;
    }
  }

  // 4. Invoice number match
  const invoiceMatch = command.match(/#?(\d{3,6})/);
  if (invoiceMatch) {
    const needle = invoiceMatch[1];
    const byInvoice = customers.find(
      (c) => c.openInvoice && c.openInvoice.replace('#', '') === needle
    );
    if (byInvoice) return byInvoice;
  }

  return null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function detectChannelFromCommand(
  command: string,
  customer: Customer | null,
  defaultChannel: DeliveryChannel
): DeliveryChannel {
  const lower = command.toLowerCase();
  if (/\b(sms|text|text message|whatsapp|phone)\b/.test(lower)) {
    return 'sms';
  }
  if (/\b(email|mail|inbox)\b/.test(lower)) {
    return 'email';
  }
  if (customer) {
    return customer.preferredChannel;
  }
  return defaultChannel;
}

export function parseScheduleFromCommand(
  command: string,
  defaultSendTime: string,
  now: Date = new Date()
): { scheduledFor: string; scheduledLabel: string } {
  const lower = command.toLowerCase();
  const [defaultHourStr, defaultMinuteStr] = (defaultSendTime || '09:00').split(':');
  let hour = Number.parseInt(defaultHourStr || '9', 10);
  let minute = Number.parseInt(defaultMinuteStr || '0', 10);
  if (Number.isNaN(hour)) hour = 9;
  if (Number.isNaN(minute)) minute = 0;

  // Parse explicit clock time like "at 3 PM", "at 9:30 am", "14:00"
  const timeMatch = lower.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (timeMatch) {
    let parsedHour = Number.parseInt(timeMatch[1], 10);
    const parsedMinute = timeMatch[2] ? Number.parseInt(timeMatch[2], 10) : 0;
    const meridiem = timeMatch[3];
    if (meridiem === 'pm' && parsedHour < 12) parsedHour += 12;
    if (meridiem === 'am' && parsedHour === 12) parsedHour = 0;
    hour = parsedHour;
    minute = parsedMinute;
  }

  const target = new Date(now.getTime());
  target.setSeconds(0, 0);

  // Relative hours: "in 2 hours"
  const inHoursMatch = lower.match(/\bin\s+(\d{1,2})\s+hours?\b/);
  if (inHoursMatch) {
    const offsetHours = Number.parseInt(inHoursMatch[1], 10);
    target.setTime(now.getTime() + offsetHours * 60 * 60 * 1000);
    target.setSeconds(0, 0);
    return {
      scheduledFor: target.toISOString(),
      scheduledLabel: formatScheduleLabel(target, now),
    };
  }

  let dayResolved = false;

  if (/\btomorrow\b/.test(lower)) {
    target.setDate(target.getDate() + 1);
    dayResolved = true;
  } else if (/\btoday\b/.test(lower)) {
    dayResolved = true;
  } else {
    const weekdays = [
      'sunday',
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday',
    ];
    for (let i = 0; i < weekdays.length; i++) {
      const dayRegex = new RegExp(`\\b(next\\s+)?${weekdays[i]}\\b`);
      const match = lower.match(dayRegex);
      if (match) {
        const currentDay = target.getDay();
        let diff = (i - currentDay + 7) % 7;
        if (diff === 0 || match[1]) {
          diff = diff === 0 ? 7 : diff;
          if (match[1] && diff < 7 && i <= currentDay) {
            // already next week
          } else if (match[1] && diff < 4) {
            diff += 7;
          }
        }
        target.setDate(target.getDate() + diff);
        dayResolved = true;
        break;
      }
    }
  }

  target.setHours(hour, minute, 0, 0);

  // If no explicit day was mentioned and the time already passed today, move to tomorrow
  if (!dayResolved && target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }

  return {
    scheduledFor: target.toISOString(),
    scheduledLabel: formatScheduleLabel(target, now),
  };
}

export function formatScheduleLabel(target: Date, now: Date = new Date()): string {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const dayDiff = Math.round(
    (startOfTarget.getTime() - startOfToday.getTime()) / (24 * 60 * 60 * 1000)
  );

  const timeStr = target.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });

  if (dayDiff === 0) return `Today, ${timeStr}`;
  if (dayDiff === 1) return `Tomorrow, ${timeStr}`;
  if (dayDiff > 1 && dayDiff <= 6) {
    const weekday = target.toLocaleDateString('en-US', { weekday: 'short' });
    return `${weekday}, ${timeStr}`;
  }
  const datePart = target.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
  return `${datePart}, ${timeStr}`;
}

export function extractUnknownRecipientName(command: string): string {
  const patterns = [
    /\bremind\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/,
    /\bto\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/,
    /\bwith\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/,
    /\bfor\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/,
  ];
  for (const pattern of patterns) {
    const match = command.match(pattern);
    if (match && match[1]) {
      const candidate = match[1].trim();
      if (!/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Tomorrow|Today)$/i.test(candidate)) {
        return candidate;
      }
    }
  }
  return 'Customer';
}

interface DraftTopic {
  kind: 'invoice' | 'renewal' | 'onboarding' | 'checkin' | 'general';
  invoiceRef?: string;
  summary: string;
}

function detectTopic(command: string, customer: Customer | null): DraftTopic {
  const lower = command.toLowerCase();
  const invoiceMatch = command.match(/(?:invoice\s*#?|#)(\d{3,6})/i);
  const invoiceRef = invoiceMatch ? `#${invoiceMatch[1]}` : customer?.openInvoice;

  if (/\b(invoice|payment|balance|overdue|billing|pay)\b/.test(lower) || invoiceMatch) {
    return {
      kind: 'invoice',
      invoiceRef: invoiceRef || '#1042',
      summary: `Invoice ${invoiceRef || '#1042'} follow-up`,
    };
  }
  if (/\b(renewal|renew|contract|subscription|plan)\b/.test(lower)) {
    return {
      kind: 'renewal',
      summary: 'Upcoming renewal check-in',
    };
  }
  if (/\b(onboarding|kickoff|setup|implementation|review)\b/.test(lower)) {
    return {
      kind: 'onboarding',
      summary: 'Onboarding review reminder',
    };
  }
  if (/\b(check-in|check in|catch up|quick call|touch base|meeting)\b/.test(lower)) {
    return {
      kind: 'checkin',
      summary: 'Quick check-in',
    };
  }
  return {
    kind: 'general',
    summary: 'Follow-up reminder',
  };
}

function buildMessageCopy(
  topic: DraftTopic,
  firstName: string,
  senderName: string,
  channel: DeliveryChannel,
  tone: MessageTone,
  customer: Customer | null,
  rawCommand: string
): { subject: string; message: string } {
  const balanceText =
    customer?.openBalance && customer.openBalance > 0
      ? ` ($${customer.openBalance.toLocaleString('en-US')})`
      : '';

  const greeting =
    tone === 'formal' ? `Dear ${firstName},` : tone === 'warm' ? `Hi ${firstName},` : `Hi ${firstName},`;
  const signoff =
    channel === 'sms'
      ? `— ${senderName}`
      : tone === 'formal'
        ? `\n\nBest regards,\n${senderName}`
        : `\n\nBest,\n${senderName}`;

  if (topic.kind === 'invoice') {
    const ref = topic.invoiceRef ?? '#1042';
    const subject = `Reminder: Invoice ${ref}${customer?.company ? ` · ${customer.company}` : ''}`;
    if (channel === 'sms') {
      return {
        subject,
        message: `${greeting} friendly reminder that invoice ${ref}${balanceText} is open. Let me know if you need the payment link resent. ${signoff}`,
      };
    }
    const body =
      tone === 'formal'
        ? `${greeting}\n\nThis is a courtesy reminder regarding invoice ${ref}${balanceText}. Please let us know if you need an updated copy or have any questions for your accounts payable team.${signoff}`
        : tone === 'warm'
          ? `${greeting}\n\nHope your week is going well. Just checking in on invoice ${ref}${balanceText} — let me know if there is anything you need from our side to wrap this up.${signoff}`
          : `${greeting}\n\nQuick reminder regarding invoice ${ref}${balanceText}. Please reply if you need a fresh payment link or have any questions.${signoff}`;
    return { subject, message: body };
  }

  if (topic.kind === 'renewal') {
    const subject = `Upcoming renewal for ${customer?.company || firstName}`;
    if (channel === 'sms') {
      return {
        subject,
        message: `${greeting} wanted to check in ahead of your upcoming renewal. Happy to review any plan questions this week. ${signoff}`,
      };
    }
    const body =
      tone === 'formal'
        ? `${greeting}\n\nYour current agreement is approaching its renewal date. Please let me know a convenient time to review your upcoming term and confirm any adjustments.${signoff}`
        : `${greeting}\n\nChecking in ahead of your upcoming renewal to make sure everything is on track. Would you like to walk through any updates before it renews?${signoff}`;
    return { subject, message: body };
  }

  if (topic.kind === 'onboarding') {
    const subject = `Onboarding review — ${customer?.company || firstName}`;
    if (channel === 'sms') {
      return {
        subject,
        message: `${greeting} reminder about our upcoming onboarding review. Reply if you'd like to add anything to the agenda. ${signoff}`,
      };
    }
    return {
      subject,
      message: `${greeting}\n\nLooking forward to our upcoming onboarding review. Let me know if there are specific workflows or team questions you would like us to prioritize.${signoff}`,
    };
  }

  if (topic.kind === 'checkin') {
    const subject = `Quick check-in`;
    if (channel === 'sms') {
      return {
        subject,
        message: `${greeting} checking in to see how everything is going on your end. Let me know if you have a few minutes to connect. ${signoff}`,
      };
    }
    return {
      subject,
      message: `${greeting}\n\nWanted to do a quick check-in to make sure everything has been running smoothly for your team. Feel free to reply here if anything needs attention.${signoff}`,
    };
  }

  const cleanedTopic = rawCommand.replace(/^remind\s+\w+(?:\s+\w+)?\s*(?:about|to)?\s*/i, '').trim();
  const subject = `Quick follow-up`;
  if (channel === 'sms') {
    return {
      subject,
      message: `${greeting} quick reminder regarding ${cleanedTopic || 'our upcoming follow-up'}. Let me know if you have any questions. ${signoff}`,
    };
  }
  return {
    subject,
    message: `${greeting}\n\nFollowing up regarding ${cleanedTopic || 'our recent conversation'}. Please let me know if there is anything I can help with on our end.${signoff}`,
  };
}

export function prepareReminderFromCommand(
  command: string,
  customers: Customer[],
  existingReminders: Reminder[],
  settings: WorkspaceSettings,
  now: Date = new Date()
): PreparedReminderDraft {
  const trimmed = command.trim();
  const matched = matchCustomerFromCommand(trimmed, customers);
  const channel = detectChannelFromCommand(trimmed, matched, settings.defaultChannel);
  const { scheduledFor, scheduledLabel } = parseScheduleFromCommand(
    trimmed,
    settings.defaultSendTime,
    now
  );
  const topic = detectTopic(trimmed, matched);

  const customerName = matched ? matched.name : extractUnknownRecipientName(trimmed);
  const firstName = customerName.split(/\s+/)[0] || 'there';
  const company = matched ? matched.company : 'Unassigned contact';
  const recipientContact = matched
    ? channel === 'sms'
      ? matched.phone || matched.email
      : matched.email
    : channel === 'sms'
      ? '+1 (555) 010-0000'
      : `${firstName.toLowerCase()}@example.com`;

  const customerReminders = matched
    ? existingReminders.filter((r) => r.customerId === matched.id)
    : [];

  const { subject, message } = buildMessageCopy(
    topic,
    firstName,
    settings.senderName,
    channel,
    settings.tone,
    matched,
    trimmed
  );

  const channelLabel = channel === 'email' ? 'Email' : 'SMS';
  const historySummary = matched
    ? matched.openInvoice
      ? `Found open invoice ${matched.openInvoice}${
          matched.openBalance ? ` ($${matched.openBalance.toLocaleString('en-US')})` : ''
        } · ${customerReminders.length} prior reminder${customerReminders.length === 1 ? '' : 's'}`
      : `${customerReminders.length} prior reminder${customerReminders.length === 1 ? '' : 's'} on file`
    : 'No prior reminders found for this contact';

  return {
    command: trimmed,
    customerId: matched ? matched.id : null,
    customerName,
    company,
    recipientContact,
    channel,
    subject,
    message,
    scheduledFor,
    scheduledLabel,
    matchedCustomer: Boolean(matched),
    steps: [
      {
        id: 'understand',
        label: 'Understanding command',
        detail: `${topic.summary} via ${channelLabel} · ${scheduledLabel}`,
      },
      {
        id: 'lookup',
        label: 'Looking up customer',
        detail: matched
          ? `Matched ${matched.name} (${matched.company}) · ${recipientContact}`
          : `No saved record for "${customerName}" · prepared manual recipient`,
      },
      {
        id: 'history',
        label: 'Checking recent history',
        detail: historySummary,
      },
      {
        id: 'draft',
        label: 'Preparing reminder draft',
        detail: `Drafted ${settings.tone} ${channelLabel.toLowerCase()} ready for your review`,
      },
    ],
  };
}

export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.round(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
