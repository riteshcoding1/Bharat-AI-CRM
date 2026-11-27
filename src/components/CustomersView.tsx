import { useEffect, useMemo, useState } from 'react';
import { Mic, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { Customer, CustomerStatus, DeliveryChannel, Reminder } from '../types';
import {
  formatRelativeTime,
  validateCustomerInput,
  type CustomerInput,
} from '../lib/voiceAgent';

interface CustomersViewProps {
  customers: Customer[];
  reminders: Reminder[];
  onCreateCustomer: (input: CustomerInput) => Promise<Customer>;
  onUpdateCustomer: (id: string, input: Partial<CustomerInput>) => Promise<Customer>;
  onDeleteCustomer: (id: string) => Promise<void>;
  onDraftReminderForCustomer: (customer: Customer) => void;
}

const STATUS_LABELS: Record<CustomerStatus, { label: string; colorClass: string }> = {
  active: { label: 'Active', colorClass: 'text-[#15803D]' },
  needs_followup: { label: 'Needs follow-up', colorClass: 'text-[#B45309]' },
  inactive: { label: 'Inactive', colorClass: 'text-[#71717A]' },
};

const EMPTY_FORM: CustomerInput = {
  name: '',
  company: '',
  email: '',
  phone: '',
  preferredChannel: 'email',
  status: 'active',
  openInvoice: '',
  openBalance: 0,
  notes: '',
};

export function CustomersView({
  customers,
  reminders,
  onCreateCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
  onDraftReminderForCustomer,
}: CustomersViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CustomerStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [form, setForm] = useState<CustomerInput>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedId) ?? null,
    [customers, selectedId]
  );

  const filteredCustomers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return customers.filter((customer) => {
      if (statusFilter !== 'all' && customer.status !== statusFilter) return false;
      if (!query) return true;
      return (
        customer.name.toLowerCase().includes(query) ||
        customer.company.toLowerCase().includes(query) ||
        customer.email.toLowerCase().includes(query) ||
        (customer.openInvoice ?? '').toLowerCase().includes(query)
      );
    });
  }, [customers, search, statusFilter]);

  const customerReminders = useMemo(() => {
    if (!selectedCustomer) return [];
    return reminders.filter((r) => r.customerId === selectedCustomer.id);
  }, [reminders, selectedCustomer]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (modalOpen) {
          setModalOpen(false);
        } else if (selectedId) {
          setSelectedId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, selectedId]);

  const openCreateModal = () => {
    setEditingCustomer(null);
    setForm(EMPTY_FORM);
    setFormErrors({});
    setApiError(null);
    setModalOpen(true);
  };

  const openEditModal = (customer: Customer) => {
    setEditingCustomer(customer);
    setForm({
      name: customer.name,
      company: customer.company,
      email: customer.email,
      phone: customer.phone,
      preferredChannel: customer.preferredChannel,
      status: customer.status,
      openInvoice: customer.openInvoice ?? '',
      openBalance: customer.openBalance ?? 0,
      notes: customer.notes,
    });
    setFormErrors({});
    setApiError(null);
    setModalOpen(true);
  };

  const handleSubmitForm = async (event: React.FormEvent) => {
    event.preventDefault();
    const errors = validateCustomerInput(form);
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setSubmitting(true);
    setApiError(null);
    try {
      const payload: CustomerInput = {
        ...form,
        openInvoice: form.openInvoice?.trim() || undefined,
        openBalance: Number(form.openBalance) || 0,
      };
      if (editingCustomer) {
        await onUpdateCustomer(editingCustomer.id, payload);
      } else {
        const created = await onCreateCustomer(payload);
        setSelectedId(created.id);
      }
      setModalOpen(false);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    await onDeleteCustomer(id);
    if (selectedId === id) setSelectedId(null);
    setConfirmDeleteId(null);
  };

  return (
    <div className="w-full max-w-[1060px] mx-auto px-5 sm:px-8 py-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#EFEFF1]">
        <div>
          <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[#111113]">
            Customers
          </h1>
          <p className="mt-1 text-[13.5px] text-[#71717A]">
            Directory of contacts and open invoice context used by the voice assistant.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#111113] px-3.5 py-2 text-[13px] font-medium text-white hover:bg-[#27272A] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          Add customer
        </button>
      </div>

      {/* Controls */}
      <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A1A1AA]"
            strokeWidth={1.75}
          />
          <label htmlFor="customer-search" className="sr-only">
            Search customers
          </label>
          <input
            id="customer-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, company, or invoice…"
            className="w-full rounded-md border border-[#E4E4E7] bg-white pl-8.5 pr-3 py-1.5 text-[13.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:border-[#4F46E5] focus:outline-none"
          />
        </div>

        <div
          role="group"
          aria-label="Filter customers by status"
          className="inline-flex items-center rounded-md border border-[#E6E6E8] bg-[#FAFAFA] p-0.5 self-start sm:self-auto"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'active', label: 'Active' },
              { id: 'needs_followup', label: 'Needs follow-up' },
              { id: 'inactive', label: 'Inactive' },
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

      {/* Table */}
      <div className="mt-5 rounded-lg border border-[#E6E6E8] bg-white overflow-hidden">
        {filteredCustomers.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-[14px] font-medium text-[#111113]">No matching customers</p>
            <p className="mt-1 text-[13px] text-[#71717A]">
              {customers.length === 0
                ? 'Add your first customer so Bharat AI CRM can reference them during voice commands.'
                : 'Try adjusting your search query or status filter.'}
            </p>
            {customers.length === 0 ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#111113] px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#27272A]"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                Add customer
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
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EFEFF1] bg-[#FAFAFA] text-[12px] font-medium text-[#71717A]">
                  <th className="py-2.5 px-4 font-medium">Customer</th>
                  <th className="py-2.5 px-4 font-medium">Contact</th>
                  <th className="py-2.5 px-4 font-medium">Channel</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Open balance</th>
                  <th className="py-2.5 px-4 font-medium text-right">Last contact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F2] text-[13.5px]">
                {filteredCustomers.map((customer) => {
                  const statusMeta = STATUS_LABELS[customer.status];
                  const isSelected = selectedId === customer.id;
                  return (
                    <tr
                      key={customer.id}
                      onClick={() => setSelectedId(customer.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#F5F6FF]' : 'hover:bg-[#FAFAFA]'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(customer.id);
                          }}
                          className="text-left group focus-visible:outline-2 rounded"
                        >
                          <div className="font-medium text-[#111113] group-hover:text-[#4F46E5] transition-colors">
                            {customer.name}
                          </div>
                          <div className="text-[12.5px] text-[#71717A]">{customer.company}</div>
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-[#3F3F46]">{customer.email}</div>
                        {customer.phone && (
                          <div className="text-[12px] font-mono tabular-nums text-[#71717A]">
                            {customer.phone}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[#52525B]">
                        {customer.preferredChannel === 'email' ? 'Email' : 'SMS'}
                      </td>
                      <td className={`py-3 px-4 font-medium ${statusMeta.colorClass}`}>
                        {statusMeta.label}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111113]">
                        {customer.openBalance && customer.openBalance > 0 ? (
                          <div>
                            <span>${customer.openBalance.toLocaleString('en-US')}</span>
                            {customer.openInvoice && (
                              <span className="ml-1.5 text-[12px] text-[#71717A]">
                                {customer.openInvoice}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#A1A1AA]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[12.5px] text-[#71717A]">
                        {formatRelativeTime(customer.lastContactedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Customer Detail Side Panel */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <button
            type="button"
            aria-label="Close customer details"
            className="fixed inset-0 bg-black/20"
            onClick={() => {
              setSelectedId(null);
              setConfirmDeleteId(null);
            }}
          />
          <aside
            aria-label={`Details for ${selectedCustomer.name}`}
            className="relative z-50 w-full max-w-md h-full bg-white border-l border-[#E6E6E8] flex flex-col overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#EFEFF1] px-6 py-5">
              <div>
                <h2 className="font-display text-[18px] font-semibold text-[#111113]">
                  {selectedCustomer.name}
                </h2>
                <p className="mt-0.5 text-[13px] text-[#71717A]">
                  {selectedCustomer.company} ·{' '}
                  <span className={STATUS_LABELS[selectedCustomer.status].colorClass}>
                    {STATUS_LABELS[selectedCustomer.status].label}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setConfirmDeleteId(null);
                }}
                aria-label="Close panel"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#71717A] hover:bg-[#F5F5F6] hover:text-[#111113]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="px-6 py-5 space-y-6 flex-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDraftReminderForCustomer(selectedCustomer)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#4F46E5] px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#4338CA] transition-colors whitespace-nowrap"
                >
                  <Mic className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Draft reminder
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(selectedCustomer)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13px] font-medium text-[#111113] hover:bg-[#F5F5F6] transition-colors whitespace-nowrap"
                >
                  <Pencil className="h-3.5 w-3.5 text-[#52525B]" strokeWidth={1.75} />
                  Edit
                </button>
              </div>

              <dl className="divide-y divide-[#F0F0F2] border-t border-b border-[#EFEFF1] text-[13.5px]">
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#71717A]">Email</dt>
                  <dd className="text-[#111113] text-right truncate">{selectedCustomer.email}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#71717A]">Phone</dt>
                  <dd className="font-mono tabular-nums text-[#111113]">
                    {selectedCustomer.phone || '—'}
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#71717A]">Preferred channel</dt>
                  <dd className="text-[#111113]">
                    {selectedCustomer.preferredChannel === 'email' ? 'Email' : 'SMS'}
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#71717A]">Open invoice</dt>
                  <dd className="font-mono tabular-nums text-[#111113]">
                    {selectedCustomer.openInvoice
                      ? `${selectedCustomer.openInvoice} · $${(
                          selectedCustomer.openBalance ?? 0
                        ).toLocaleString('en-US')}`
                      : 'None'}
                  </dd>
                </div>
              </dl>

              <div>
                <h3 className="text-[12.5px] font-medium text-[#71717A]">Notes</h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#3F3F46]">
                  {selectedCustomer.notes || 'No notes recorded yet.'}
                </p>
              </div>

              <div>
                <h3 className="text-[12.5px] font-medium text-[#71717A]">
                  Recent reminders ({customerReminders.length})
                </h3>
                {customerReminders.length === 0 ? (
                  <p className="mt-2 text-[13px] text-[#71717A]">
                    No reminders have been scheduled for this customer yet.
                  </p>
                ) : (
                  <ul className="mt-2 divide-y divide-[#F0F0F2] border-t border-[#EFEFF1]">
                    {customerReminders.map((rem) => (
                      <li key={rem.id} className="py-3">
                        <div className="flex items-center justify-between gap-2 text-[13px]">
                          <span className="font-medium text-[#111113] truncate">{rem.subject}</span>
                          <span className="text-[12px] text-[#71717A] capitalize shrink-0">
                            {rem.status}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[12px] font-mono tabular-nums text-[#71717A]">
                          {rem.channel === 'email' ? 'Email' : 'SMS'} · {rem.scheduledLabel}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="border-t border-[#EFEFF1] px-6 py-4 bg-[#FAFAFA]">
              {confirmDeleteId === selectedCustomer.id ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px] text-[#B91C1C]">Remove this customer?</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-md px-2.5 py-1 text-[12.5px] font-medium text-[#52525B] hover:bg-[#EFEFF1]"
                    >
                      Keep
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(selectedCustomer.id)}
                      className="rounded-md bg-[#B91C1C] px-3 py-1 text-[12.5px] font-medium text-white hover:bg-[#991B1B]"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(selectedCustomer.id)}
                  className="inline-flex items-center gap-1.5 text-[13px] text-[#71717A] hover:text-[#B91C1C] transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Delete customer
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Create / Edit Customer Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <button
            type="button"
            aria-label="Close modal"
            className="fixed inset-0 bg-black/25"
            onClick={() => setModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-lg rounded-lg border border-[#E6E6E8] bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#EFEFF1] px-6 py-4">
              <h2
                id="customer-modal-title"
                className="font-display text-[16px] font-semibold text-[#111113]"
              >
                {editingCustomer ? 'Edit customer' : 'Add customer'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close customer modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#71717A] hover:bg-[#F5F5F6] hover:text-[#111113]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} noValidate className="px-6 py-5 space-y-4">
              {apiError && (
                <p
                  role="alert"
                  className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[13px] text-[#B91C1C]"
                >
                  {apiError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="cust-name"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    Full name
                  </label>
                  <input
                    id="cust-name"
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Jordan Alvarez"
                    className="w-full rounded-md border border-[#E4E4E7] px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  />
                  {formErrors.name && (
                    <p className="mt-1 text-[12px] text-[#B91C1C]">{formErrors.name}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="cust-company"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    Company
                  </label>
                  <input
                    id="cust-company"
                    type="text"
                    value={form.company}
                    onChange={(e) => setForm({ ...form, company: e.target.value })}
                    placeholder="Harbor Systems"
                    className="w-full rounded-md border border-[#E4E4E7] px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  />
                  {formErrors.company && (
                    <p className="mt-1 text-[12px] text-[#B91C1C]">{formErrors.company}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="cust-email"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    Email
                  </label>
                  <input
                    id="cust-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="jordan@harborsystems.io"
                    className="w-full rounded-md border border-[#E4E4E7] px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  />
                  {formErrors.email && (
                    <p className="mt-1 text-[12px] text-[#B91C1C]">{formErrors.email}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="cust-phone"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    Phone
                  </label>
                  <input
                    id="cust-phone"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+1 (415) 555-0190"
                    className="w-full rounded-md border border-[#E4E4E7] px-3 py-1.5 text-[13.5px] font-mono tabular-nums text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  />
                  {formErrors.phone && (
                    <p className="mt-1 text-[12px] text-[#B91C1C]">{formErrors.phone}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="cust-channel"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    Preferred channel
                  </label>
                  <select
                    id="cust-channel"
                    value={form.preferredChannel}
                    onChange={(e) =>
                      setForm({ ...form, preferredChannel: e.target.value as DeliveryChannel })
                    }
                    className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  >
                    <option value="email">Email</option>
                    <option value="sms">SMS</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="cust-status"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    Status
                  </label>
                  <select
                    id="cust-status"
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as CustomerStatus })
                    }
                    className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  >
                    <option value="active">Active</option>
                    <option value="needs_followup">Needs follow-up</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="cust-invoice"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    Open invoice (optional)
                  </label>
                  <input
                    id="cust-invoice"
                    type="text"
                    value={form.openInvoice ?? ''}
                    onChange={(e) => setForm({ ...form, openInvoice: e.target.value })}
                    placeholder="#1055"
                    className="w-full rounded-md border border-[#E4E4E7] px-3 py-1.5 text-[13.5px] font-mono text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cust-balance"
                    className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                  >
                    Open balance (USD)
                  </label>
                  <input
                    id="cust-balance"
                    type="number"
                    min="0"
                    step="1"
                    value={form.openBalance ?? 0}
                    onChange={(e) =>
                      setForm({ ...form, openBalance: Number(e.target.value) || 0 })
                    }
                    className="w-full rounded-md border border-[#E4E4E7] px-3 py-1.5 text-[13.5px] font-mono tabular-nums text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="cust-notes"
                  className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
                >
                  Notes
                </label>
                <textarea
                  id="cust-notes"
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Preferred outreach cadence or billing context…"
                  className="w-full rounded-md border border-[#E4E4E7] px-3 py-2 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                />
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
                    : editingCustomer
                      ? 'Save changes'
                      : 'Add customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
