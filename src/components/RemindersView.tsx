import { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Search, Send, Trash2, X } from 'lucide-react';
import type { Customer, DeliveryChannel, Reminder, ReminderStatus } from '../types';
import {
  formatScheduleLabel,
  validateReminderInput,
  type ReminderInput,
} from '../lib/voiceAgent';

interface RemindersViewProps {
  reminders: Reminder[];
  customers: Customer[];
  onCreateReminder: (input: ReminderInput) => Promise<Reminder>;
  onUpdateReminder: (id: string, input: Partial<ReminderInput>) => Promise<Reminder>;
  onDeleteReminder: (id: string) => Promise<void>;
}

const STATUS_STYLE: Record<ReminderStatus, { label: string; colorClass: string }> = {
  scheduled: { label: 'Scheduled', colorClass: 'text-[#4F46E5]' },
  sent: { label: 'Sent', colorClass: 'text-[#15803D]' },
  draft: { label: 'Draft', colorClass: 'text-[#B45309]' },
  cancelled: { label: 'Cancelled', colorClass: 'text-[#71717A]' },
};

function toDatetimeLocalValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function defaultTomorrowIso(): string {
  const now = new Date();
  const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 0, 0);
  return dt.toISOString();
}

export function RemindersView({
  reminders,
  customers,
  onCreateReminder,
  onUpdateReminder,
  onDeleteReminder,
}: RemindersViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReminderStatus>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState<Reminder | null>(null);
  const [customerId, setCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [recipientContact, setRecipientContact] = useState('');
  const [channel, setChannel] = useState<DeliveryChannel>('email');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [scheduledLocal, setScheduledLocal] = useState('');
  const [status, setStatus] = useState<ReminderStatus>('scheduled');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredReminders = useMemo(() => {
    const query = search.trim().toLowerCase();
    return reminders.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!query) return true;
      return (
        item.customerName.toLowerCase().includes(query) ||
        item.subject.toLowerCase().includes(query) ||
        item.message.toLowerCase().includes(query) ||
        item.recipientContact.toLowerCase().includes(query)
      );
    });
  }, [reminders, search, statusFilter]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const openNewModal = () => {
    setEditingReminder(null);
    const first = customers[0];
    setCustomerId(first ? first.id : '');
    setCustomerName(first ? first.name : '');
    setRecipientContact(
      first ? (first.preferredChannel === 'sms' ? first.phone || first.email : first.email) : ''
    );
    setChannel(first ? first.preferredChannel : 'email');
    setSubject('');
    setMessage('');
    setScheduledLocal(toDatetimeLocalValue(defaultTomorrowIso()));
    setStatus('scheduled');
    setFormErrors({});
    setModalOpen(true);
  };

  const openEditModal = (reminder: Reminder) => {
    setEditingReminder(reminder);
    setCustomerId(reminder.customerId ?? '');
    setCustomerName(reminder.customerName);
    setRecipientContact(reminder.recipientContact);
    setChannel(reminder.channel);
    setSubject(reminder.subject);
    setMessage(reminder.message);
    setScheduledLocal(toDatetimeLocalValue(reminder.scheduledFor));
    setStatus(reminder.status);
    setFormErrors({});
    setModalOpen(true);
  };

  const handleCustomerPick = (pickedId: string) => {
    setCustomerId(pickedId);
    const found = customers.find((c) => c.id === pickedId);
    if (found) {
      setCustomerName(found.name);
      setChannel(found.preferredChannel);
      setRecipientContact(
        found.preferredChannel === 'sms' ? found.phone || found.email : found.email
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDate = scheduledLocal ? new Date(scheduledLocal) : new Date(NaN);
    const iso = Number.isNaN(parsedDate.getTime()) ? '' : parsedDate.toISOString();

    const payload: ReminderInput = {
      customerId: customerId || null,
      customerName: customerName.trim(),
      recipientContact: recipientContact.trim(),
      channel,
      subject: subject.trim(),
      message: message.trim(),
      scheduledFor: iso,
      scheduledLabel: iso ? formatScheduleLabel(parsedDate, new Date()) : '',
      status,
    };

    const errors = validateReminderInput(payload);
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      if (editingReminder) {
        await onUpdateReminder(editingReminder.id, payload);
      } else {
        await onCreateReminder(payload);
      }
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickStatus = async (reminder: Reminder, nextStatus: ReminderStatus) => {
    setBusyId(reminder.id);
    try {
      await onUpdateReminder(reminder.id, {
        status: nextStatus,
        ...(nextStatus === 'sent' ? { scheduledFor: new Date().toISOString() } : {}),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteReminder(id);
      if (expandedId === id) setExpandedId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="w-full max-w-[1060px] mx-auto px-5 sm:px-8 py-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#EFEFF1]">
        <div>
          <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[#111113]">
            Reminders
          </h1>
          <p className="mt-1 text-[13.5px] text-[#71717A]">
            Scheduled, drafted, and delivered customer follow-ups.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#111113] px-3.5 py-2 text-[13px] font-medium text-white hover:bg-[#27272A] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          New reminder
        </button>
      </div>

      {/* Filters */}
      <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A1A1AA]"
            strokeWidth={1.75}
          />
          <label htmlFor="reminder-search" className="sr-only">
            Search reminders
          </label>
          <input
            id="reminder-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, subject, or message…"
            className="w-full rounded-md border border-[#E4E4E7] bg-white pl-8.5 pr-3 py-1.5 text-[13.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:border-[#4F46E5] focus:outline-none"
          />
        </div>

        <div
          role="group"
          aria-label="Filter reminders by status"
          className="inline-flex items-center rounded-md border border-[#E6E6E8] bg-[#FAFAFA] p-0.5 self-start sm:self-auto overflow-x-auto max-w-full"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'scheduled', label: 'Scheduled' },
              { id: 'draft', label: 'Draft' },
              { id: 'sent', label: 'Sent' },
              { id: 'cancelled', label: 'Cancelled' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              aria-pressed={statusFilter === tab.id}
              className={`rounded px-2.5 py-1 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white text-[#111113] border border-[#E4E4E7]'
                  : 'text-[#52525B] hover:text-[#111113] border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Reminders List */}
      <div className="mt-5 rounded-lg border border-[#E6E6E8] bg-white overflow-hidden">
        {filteredReminders.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-[14px] font-medium text-[#111113]">No reminders found</p>
            <p className="mt-1 text-[13px] text-[#71717A]">
              {reminders.length === 0
                ? 'Use the voice assistant on Home or create a reminder manually.'
                : 'Try a different filter or search query.'}
            </p>
            {reminders.length === 0 ? (
              <button
                type="button"
                onClick={openNewModal}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#111113] px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#27272A]"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                New reminder
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                }}
                className="mt-4 rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13px] font-medium text-[#111113] hover:bg-[#F5F5F6]"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-[#F0F0F2]">
            {filteredReminders.map((reminder) => {
              const style = STATUS_STYLE[reminder.status];
              const isExpanded = expandedId === reminder.id;
              const isBusy = busyId === reminder.id;

              return (
                <li key={reminder.id} className="transition-colors hover:bg-[#FAFAFA]">
                  <div className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : reminder.id)}
                      aria-expanded={isExpanded}
                      className="min-w-0 flex-1 text-left focus-visible:outline-2 rounded"
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-[14px] font-medium text-[#111113]">
                          {reminder.customerName}
                        </span>
                        <span aria-hidden="true" className="text-[#D4D4D8]">
                          ·
                        </span>
                        <span className="text-[13.5px] text-[#3F3F46] truncate">
                          {reminder.subject}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-[#71717A]">
                        <span>{reminder.channel === 'email' ? 'Email' : 'SMS'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[12px]">{reminder.recipientContact}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[12px]">
                          {reminder.scheduledLabel}
                        </span>
                      </div>
                    </button>

                    <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                      <span className={`text-[12.5px] font-medium ${style.colorClass}`}>
                        {style.label}
                      </span>

                      <div className="flex items-center gap-1.5">
                        {(reminder.status === 'scheduled' || reminder.status === 'draft') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQuickStatus(reminder, 'sent')}
                            aria-label={`Send reminder to ${reminder.customerName} now`}
                            className="inline-flex items-center gap-1 rounded-md border border-[#E4E4E7] bg-white px-2.5 py-1 text-[12px] font-medium text-[#111113] hover:bg-[#F5F5F6] disabled:opacity-50 whitespace-nowrap"
                          >
                            <Send className="h-3 w-3 text-[#4F46E5]" strokeWidth={1.75} />
                            Send now
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditModal(reminder)}
                          aria-label={`Edit reminder for ${reminder.customerName}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#71717A] hover:bg-[#EFEFF1] hover:text-[#111113]"
                        >
                          <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                        {reminder.status === 'scheduled' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQuickStatus(reminder, 'cancelled')}
                            aria-label={`Cancel reminder for ${reminder.customerName}`}
                            className="rounded-md px-2 py-1 text-[12px] text-[#71717A] hover:bg-[#EFEFF1] hover:text-[#B91C1C]"
                          >
                            Cancel
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(reminder.id)}
                            aria-label={`Delete reminder for ${reminder.customerName}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#71717A] hover:bg-[#EFEFF1] hover:text-[#B91C1C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-[#F0F0F2] bg-[#FAFAFA] px-5 py-4 space-y-2">
                      <p className="text-[13.5px] leading-relaxed text-[#3F3F46] whitespace-pre-line">
                        {reminder.message}
                      </p>
                      {reminder.sourceCommand && (
                        <p className="pt-1 text-[12px] text-[#71717A]">
                          Voice command: “{reminder.sourceCommand}”
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Create / Edit Reminder Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reminder-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <button
            type="button"
            aria-label="Close reminder modal"
            className="fixed inset-0 bg-black/25"
            onClick={() => setModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-lg rounded-lg border border-[#E6E6E8] bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#EFEFF1] px-6 py-4">
              <h2
                id="reminder-modal-title"
                className="font-display text-[16px] font-semibold text-[#111113]"
              >
                {editingReminder ? 'Edit reminder' : 'New reminder'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close dialog"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#71717A] hover:bg-[#F5F5F6] hover:text-[#111113]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="px-6 py-5 space-y-4">
              {!editingReminder && customers.length > 0 && (
                <div>
                  <label
                    htmlFor="rem-customer-select"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    Customer
                  </label>
                  <select
                    id="rem-customer-select"
                    value={customerId}
                    onChange={(e) => handleCustomerPick(e.target.value)}
                    className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  >
                    <option value="">Custom recipient…</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {c.company}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="rem-name"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    Recipient name
                  </label>
                  <input
                    id="rem-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full rounded-md border border-[#E4E4E7] px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  />
                  {formErrors.customerName && (
                    <p className="mt-1 text-[12px] text-[#B91C1C]">{formErrors.customerName}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="rem-contact"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    {channel === 'email' ? 'Email address' : 'Phone number'}
                  </label>
                  <input
                    id="rem-contact"
                    type="text"
                    value={recipientContact}
                    onChange={(e) => setRecipientContact(e.target.value)}
                    className="w-full rounded-md border border-[#E4E4E7] px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  />
                  {formErrors.recipientContact && (
                    <p className="mt-1 text-[12px] text-[#B91C1C]">
                      {formErrors.recipientContact}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="rem-channel"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    Channel
                  </label>
                  <select
                    id="rem-channel"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as DeliveryChannel)}
                    className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  >
                    <option value="email">Email</option>
                    <option value="sms">SMS</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="rem-schedule"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    Schedule
                  </label>
                  <input
                    id="rem-schedule"
                    type="datetime-local"
                    value={scheduledLocal}
                    onChange={(e) => setScheduledLocal(e.target.value)}
                    className="w-full rounded-md border border-[#E4E4E7] px-3 py-1.5 text-[13.5px] font-mono tabular-nums text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  />
                  {formErrors.scheduledFor && (
                    <p className="mt-1 text-[12px] text-[#B91C1C]">{formErrors.scheduledFor}</p>
                  )}
                </div>
              </div>

              {channel === 'email' && (
                <div>
                  <label
                    htmlFor="rem-subject"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    Subject
                  </label>
                  <input
                    id="rem-subject"
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Reminder: Upcoming invoice"
                    className="w-full rounded-md border border-[#E4E4E7] px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  />
                  {formErrors.subject && (
                    <p className="mt-1 text-[12px] text-[#B91C1C]">{formErrors.subject}</p>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="rem-message"
                  className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                >
                  Message
                </label>
                <textarea
                  id="rem-message"
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Write your reminder message…"
                  className="w-full rounded-md border border-[#E4E4E7] px-3 py-2 text-[13.5px] leading-relaxed text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                />
                {formErrors.message && (
                  <p className="mt-1 text-[12px] text-[#B91C1C]">{formErrors.message}</p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EFEFF1]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md px-3.5 py-1.5 text-[13px] font-medium text-[#52525B] hover:bg-[#F5F5F6]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-[#4F46E5] px-4 py-1.5 text-[13px] font-medium text-white hover:bg-[#4338CA] disabled:opacity-60"
                >
                  {submitting
                    ? 'Saving…'
                    : editingReminder
                      ? 'Save changes'
                      : 'Schedule reminder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
