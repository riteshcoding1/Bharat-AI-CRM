import { useCallback, useEffect, useMemo, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { HomeView } from './components/HomeView';
import { CustomersView } from './components/CustomersView';
import { RemindersView } from './components/RemindersView';
import { ActivityView } from './components/ActivityView';
import { SettingsView } from './components/SettingsView';
import { api } from './lib/api';
import type { CustomerInput, ReminderInput } from './lib/voiceAgent';
import type {
  ActivityItem,
  Customer,
  NavPage,
  PreparedReminderDraft,
  Reminder,
  WorkspaceSettings,
} from './types';

const DEFAULT_SETTINGS: WorkspaceSettings = {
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

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [prefilledCommand, setPrefilledCommand] = useState('');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.bootstrap();
      setCustomers(data.customers);
      setReminders(data.reminders);
      setActivity(data.activity);
      setSettings(data.settings);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load workspace data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const scheduledCount = useMemo(
    () => reminders.filter((r) => r.status === 'scheduled').length,
    [reminders]
  );

  const followupCount = useMemo(
    () => customers.filter((c) => c.status === 'needs_followup').length,
    [customers]
  );

  const handlePrepareDraft = useCallback(async (command: string): Promise<PreparedReminderDraft> => {
    const res = await api.prepareAgentDraft(command);
    setActivity((prev) => [res.activity, ...prev]);
    return res.draft;
  }, []);

  const handleApproveDraft = useCallback(async (draft: PreparedReminderDraft): Promise<Reminder> => {
    const res = await api.createReminder({
      customerId: draft.customerId,
      customerName: draft.customerName,
      recipientContact: draft.recipientContact,
      channel: draft.channel,
      subject: draft.subject,
      message: draft.message,
      scheduledFor: draft.scheduledFor,
      scheduledLabel: draft.scheduledLabel,
      status: 'scheduled',
      sourceCommand: draft.command,
    });
    setReminders((prev) => [res.reminder, ...prev]);
    setActivity((prev) => [res.activity, ...prev]);
    if (draft.customerId) {
      const nowIso = new Date().toISOString();
      setCustomers((prev) =>
        prev.map((c) => (c.id === draft.customerId ? { ...c, lastContactedAt: nowIso } : c))
      );
    }
    return res.reminder;
  }, []);

  const handleCreateCustomer = useCallback(async (input: CustomerInput): Promise<Customer> => {
    const res = await api.createCustomer(input);
    setCustomers((prev) => [res.customer, ...prev]);
    setActivity((prev) => [res.activity, ...prev]);
    return res.customer;
  }, []);

  const handleUpdateCustomer = useCallback(
    async (id: string, input: Partial<CustomerInput>): Promise<Customer> => {
      const res = await api.updateCustomer(id, input);
      setCustomers((prev) => prev.map((c) => (c.id === id ? res.customer : c)));
      setActivity((prev) => [res.activity, ...prev]);
      return res.customer;
    },
    []
  );

  const handleDeleteCustomer = useCallback(async (id: string): Promise<void> => {
    const res = await api.deleteCustomer(id);
    setCustomers((prev) => prev.filter((c) => c.id !== res.deletedId));
    setActivity((prev) => [res.activity, ...prev]);
  }, []);

  const handleCreateReminder = useCallback(async (input: ReminderInput): Promise<Reminder> => {
    const res = await api.createReminder(input);
    setReminders((prev) => [res.reminder, ...prev]);
    setActivity((prev) => [res.activity, ...prev]);
    return res.reminder;
  }, []);

  const handleUpdateReminder = useCallback(
    async (id: string, input: Partial<ReminderInput>): Promise<Reminder> => {
      const res = await api.updateReminder(id, input);
      setReminders((prev) => prev.map((r) => (r.id === id ? res.reminder : r)));
      setActivity((prev) => [res.activity, ...prev]);
      return res.reminder;
    },
    []
  );

  const handleDeleteReminder = useCallback(async (id: string): Promise<void> => {
    const res = await api.deleteReminder(id);
    setReminders((prev) => prev.filter((r) => r.id !== res.deletedId));
    setActivity((prev) => [res.activity, ...prev]);
  }, []);

  const handleSaveSettings = useCallback(
    async (next: WorkspaceSettings): Promise<WorkspaceSettings> => {
      const res = await api.updateSettings(next);
      setSettings(res.settings);
      setActivity((prev) => [res.activity, ...prev]);
      return res.settings;
    },
    []
  );

  const handleDraftReminderForCustomer = useCallback((customer: Customer) => {
    const channelHint = customer.preferredChannel === 'sms' ? ' via SMS' : '';
    const invoiceHint = customer.openInvoice ? ` about invoice ${customer.openInvoice}` : '';
    setPrefilledCommand(`Remind ${customer.name}${invoiceHint} tomorrow at 9 AM${channelHint}`);
    setActivePage('home');
  }, []);

  const handleClearPrefilled = useCallback(() => {
    setPrefilledCommand('');
  }, []);

  return (
    <div className="min-h-screen bg-white text-[#111113] flex flex-col lg:flex-row">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        settings={settings}
        scheduledCount={scheduledCount}
        mobileOpen={mobileMenuOpen}
        onMobileOpenChange={setMobileMenuOpen}
      />

      <main className="flex-1 min-w-0 bg-white">
        {loading ? (
          <div className="w-full max-w-[660px] mx-auto px-6 py-24 space-y-5" aria-busy="true">
            <div className="h-7 w-56 mx-auto rounded bg-[#F4F4F5]" />
            <div className="h-4 w-80 mx-auto rounded bg-[#F4F4F5]" />
            <div className="h-20 w-20 mx-auto rounded-full bg-[#F4F4F5] mt-8" />
            <div className="h-11 w-full rounded-lg bg-[#F4F4F5] mt-6" />
          </div>
        ) : loadError ? (
          <div className="w-full max-w-md mx-auto px-6 py-24 text-center">
            <p className="text-[15px] font-medium text-[#111113]">Unable to load Bharat AI CRM</p>
            <p className="mt-1 text-[13.5px] text-[#71717A]">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadWorkspace()}
              className="mt-4 rounded-md bg-[#111113] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#27272A]"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {activePage === 'home' && (
              <HomeView
                settings={settings}
                followupCount={followupCount}
                scheduledCount={scheduledCount}
                prefilledCommand={prefilledCommand}
                onClearPrefilledCommand={handleClearPrefilled}
                onPrepareDraft={handlePrepareDraft}
                onApproveReminder={handleApproveDraft}
                onGoToReminders={() => setActivePage('reminders')}
              />
            )}
            {activePage === 'customers' && (
              <CustomersView
                customers={customers}
                reminders={reminders}
                onCreateCustomer={handleCreateCustomer}
                onUpdateCustomer={handleUpdateCustomer}
                onDeleteCustomer={handleDeleteCustomer}
                onDraftReminderForCustomer={handleDraftReminderForCustomer}
              />
            )}
            {activePage === 'reminders' && (
              <RemindersView
                reminders={reminders}
                customers={customers}
                onCreateReminder={handleCreateReminder}
                onUpdateReminder={handleUpdateReminder}
                onDeleteReminder={handleDeleteReminder}
              />
            )}
            {activePage === 'activity' && <ActivityView activity={activity} />}
            {activePage === 'settings' && (
              <SettingsView settings={settings} onSaveSettings={handleSaveSettings} />
            )}
          </>
        )}
      </main>
    </div>
  );
}
