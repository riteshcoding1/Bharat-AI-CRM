import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectChannelFromCommand,
  matchCustomerFromCommand,
  parseScheduleFromCommand,
  prepareReminderFromCommand,
  validateCustomerInput,
  validateReminderInput,
} from './voiceAgent';
import type { Customer, WorkspaceSettings } from '../types';

const sampleCustomers: Customer[] = [
  {
    id: 'cust-1',
    name: 'Sarah Chen',
    company: 'Meridian Labs',
    email: 'sarah@meridianlabs.io',
    phone: '+1 (415) 555-0142',
    preferredChannel: 'email',
    status: 'needs_followup',
    openInvoice: '#1042',
    openBalance: 4200,
    lastContactedAt: '2026-11-24T16:30:00.000Z',
    notes: 'Prefers morning emails.',
    createdAt: '2026-08-12T10:00:00.000Z',
  },
  {
    id: 'cust-2',
    name: 'Priya Patel',
    company: 'Northstar Health',
    email: 'priya@northstarhealth.org',
    phone: '+1 (212) 555-0188',
    preferredChannel: 'sms',
    status: 'active',
    lastContactedAt: '2026-11-26T11:00:00.000Z',
    notes: 'Quick SMS check-ins preferred.',
    createdAt: '2026-09-01T10:00:00.000Z',
  },
];

const sampleSettings: WorkspaceSettings = {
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

test('matchCustomerFromCommand matches full name, company, first name, and invoice', () => {
  assert.equal(
    matchCustomerFromCommand('Remind Sarah Chen about invoice #1042 tomorrow', sampleCustomers)?.id,
    'cust-1'
  );
  assert.equal(
    matchCustomerFromCommand('Follow up with Northstar Health today', sampleCustomers)?.id,
    'cust-2'
  );
  assert.equal(
    matchCustomerFromCommand('Check on invoice #1042', sampleCustomers)?.id,
    'cust-1'
  );
  assert.equal(
    matchCustomerFromCommand('Send a note to Unknown Person', sampleCustomers),
    null
  );
});

test('detectChannelFromCommand prioritizes explicit channel then customer preference', () => {
  assert.equal(
    detectChannelFromCommand('Send an SMS to Sarah Chen', sampleCustomers[0], 'email'),
    'sms'
  );
  assert.equal(
    detectChannelFromCommand('Email Priya Patel about the deck', sampleCustomers[1], 'sms'),
    'email'
  );
  assert.equal(
    detectChannelFromCommand('Remind Priya Patel at 3 PM', sampleCustomers[1], 'email'),
    'sms'
  );
});

test('parseScheduleFromCommand resolves tomorrow and explicit clock time', () => {
  const fixedNow = new Date('2026-11-27T10:00:00');
  const result = parseScheduleFromCommand('Remind Sarah tomorrow at 9 AM', '09:00', fixedNow);
  const parsed = new Date(result.scheduledFor);
  assert.equal(parsed.getDate(), 28);
  assert.equal(parsed.getHours(), 9);
  assert.equal(parsed.getMinutes(), 0);
  assert.match(result.scheduledLabel, /^Tomorrow, 9:00 AM$/);
});

test('prepareReminderFromCommand generates 4 steps and tailored invoice copy', () => {
  const fixedNow = new Date('2026-11-27T10:00:00');
  const draft = prepareReminderFromCommand(
    'Remind Sarah Chen about invoice #1042 tomorrow at 9 AM',
    sampleCustomers,
    [],
    sampleSettings,
    fixedNow
  );
  assert.equal(draft.matchedCustomer, true);
  assert.equal(draft.customerId, 'cust-1');
  assert.equal(draft.channel, 'email');
  assert.equal(draft.steps.length, 4);
  assert.match(draft.subject, /#1042/);
  assert.match(draft.message, /4,200/);
});

test('validateCustomerInput enforces required fields and email syntax', () => {
  const emptyErrors = validateCustomerInput({});
  assert.ok(emptyErrors.name);
  assert.ok(emptyErrors.company);
  assert.ok(emptyErrors.email);

  const smsMissingPhone = validateCustomerInput({
    name: 'Alex Morgan',
    company: 'Verge Co',
    email: 'alex@verge.co',
    preferredChannel: 'sms',
    phone: '',
  });
  assert.ok(smsMissingPhone.phone);

  const valid = validateCustomerInput({
    name: 'Alex Morgan',
    company: 'Verge Co',
    email: 'alex@verge.co',
    preferredChannel: 'email',
    phone: '',
    status: 'active',
    notes: '',
  });
  assert.equal(Object.keys(valid).length, 0);
});

test('validateReminderInput checks recipient, subject for email, message, and schedule', () => {
  const invalid = validateReminderInput({ channel: 'email' });
  assert.ok(invalid.customerName);
  assert.ok(invalid.recipientContact);
  assert.ok(invalid.subject);
  assert.ok(invalid.message);
  assert.ok(invalid.scheduledFor);

  const validSms = validateReminderInput({
    customerName: 'Priya Patel',
    recipientContact: '+1 (212) 555-0188',
    channel: 'sms',
    subject: '',
    message: 'Quick check-in ahead of Friday.',
    scheduledFor: '2026-11-28T15:00:00.000Z',
  });
  assert.equal(Object.keys(validSms).length, 0);
});
