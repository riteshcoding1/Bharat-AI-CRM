import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import type { DeliveryChannel, MessageTone, WorkspaceSettings } from '../types';

interface SettingsViewProps {
  settings: WorkspaceSettings;
  onSaveSettings: (next: WorkspaceSettings) => Promise<WorkspaceSettings>;
}

export function SettingsView({ settings, onSaveSettings }: SettingsViewProps) {
  const [form, setForm] = useState<WorkspaceSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);

    if (!form.workspaceName.trim() || !form.senderName.trim() || !form.senderEmail.trim()) {
      setError('Workspace name, sender name, and sender email are required.');
      return;
    }

    setSaving(true);
    try {
      await onSaveSettings({
        ...form,
        workspaceName: form.workspaceName.trim(),
        senderName: form.senderName.trim(),
        senderEmail: form.senderEmail.trim(),
      });
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full max-w-[1060px] mx-auto px-5 sm:px-8 py-8">
      <div className="pb-6 border-b border-[#EFEFF1]">
        <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[#111113]">
          Settings
        </h1>
        <p className="mt-1 text-[13.5px] text-[#71717A]">
          Configure sender identity, voice assistant defaults, and delivery preferences.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 max-w-[660px] space-y-8" noValidate>
        {error && (
          <div
            role="alert"
            className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-[13px] text-[#B91C1C]"
          >
            {error}
          </div>
        )}

        {/* Workspace Profile */}
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-[15px] font-semibold text-[#111113]">
              Workspace profile
            </h2>
            <p className="mt-0.5 text-[13px] text-[#71717A]">
              Used when signing reminder emails and SMS messages.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="set-workspace"
                className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
              >
                Workspace name
              </label>
              <input
                id="set-workspace"
                type="text"
                value={form.workspaceName}
                onChange={(e) => {
                  setForm({ ...form, workspaceName: e.target.value });
                  setSavedNotice(false);
                }}
                className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="set-sender-name"
                className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
              >
                Sender name
              </label>
              <input
                id="set-sender-name"
                type="text"
                value={form.senderName}
                onChange={(e) => {
                  setForm({ ...form, senderName: e.target.value });
                  setSavedNotice(false);
                }}
                className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
              />
            </div>
          </div>

          <div className="max-w-sm">
            <label
              htmlFor="set-sender-email"
              className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
            >
              Reply-to email
            </label>
            <input
              id="set-sender-email"
              type="email"
              value={form.senderEmail}
              onChange={(e) => {
                setForm({ ...form, senderEmail: e.target.value });
                setSavedNotice(false);
              }}
              className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
            />
          </div>
        </section>

        <hr className="border-[#EFEFF1]" />

        {/* Voice & Drafting */}
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-[15px] font-semibold text-[#111113]">
              Voice assistant defaults
            </h2>
            <p className="mt-0.5 text-[13px] text-[#71717A]">
              How Bharat AI CRM drafts messages when channel or tone isn&apos;t specified in speech.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-[12.5px] font-medium text-[#3F3F46] mb-1.5">
                Default channel
              </span>
              <div className="inline-flex rounded-md border border-[#E6E6E8] bg-[#FAFAFA] p-0.5">
                {(['email', 'sms'] as DeliveryChannel[]).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => {
                      setForm({ ...form, defaultChannel: ch });
                      setSavedNotice(false);
                    }}
                    aria-pressed={form.defaultChannel === ch}
                    className={`rounded px-3.5 py-1 text-[13px] font-medium transition-colors ${
                      form.defaultChannel === ch
                        ? 'bg-white text-[#111113] border border-[#E4E4E7]'
                        : 'text-[#52525B] hover:text-[#111113] border border-transparent'
                    }`}
                  >
                    {ch === 'email' ? 'Email' : 'SMS'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-[12.5px] font-medium text-[#3F3F46] mb-1.5">
                Message tone
              </span>
              <div className="inline-flex rounded-md border border-[#E6E6E8] bg-[#FAFAFA] p-0.5">
                {(['concise', 'warm', 'formal'] as MessageTone[]).map((tone) => (
                  <button
                    key={tone}
                    type="button"
                    onClick={() => {
                      setForm({ ...form, tone });
                      setSavedNotice(false);
                    }}
                    aria-pressed={form.tone === tone}
                    className={`rounded px-3 py-1 text-[13px] font-medium capitalize transition-colors ${
                      form.tone === tone
                        ? 'bg-white text-[#111113] border border-[#E4E4E7]'
                        : 'text-[#52525B] hover:text-[#111113] border border-transparent'
                    }`}
                  >
                    {tone}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="max-w-xs">
            <label
              htmlFor="set-language"
              className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
            >
              Speech recognition language
            </label>
            <select
              id="set-language"
              value={form.voiceLanguage}
              onChange={(e) => {
                setForm({ ...form, voiceLanguage: e.target.value });
                setSavedNotice(false);
              }}
              className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
            >
              <option value="en-US">English (United States)</option>
              <option value="en-GB">English (United Kingdom)</option>
              <option value="en-CA">English (Canada)</option>
              <option value="en-AU">English (Australia)</option>
            </select>
          </div>
        </section>

        <hr className="border-[#EFEFF1]" />

        {/* Delivery Schedule */}
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-[15px] font-semibold text-[#111113]">
              Delivery preferences
            </h2>
            <p className="mt-0.5 text-[13px] text-[#71717A]">
              Default timing and review safeguards for outbound reminders.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="set-send-time"
                className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
              >
                Default send time
              </label>
              <input
                id="set-send-time"
                type="time"
                value={form.defaultSendTime}
                onChange={(e) => {
                  setForm({ ...form, defaultSendTime: e.target.value });
                  setSavedNotice(false);
                }}
                className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13.5px] font-mono tabular-nums text-[#111113] focus:border-[#4F46E5] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="set-timezone"
                className="block text-[12.5px] font-medium text-[#3F3F46] mb-1"
              >
                Timezone
              </label>
              <select
                id="set-timezone"
                value={form.timezone}
                onChange={(e) => {
                  setForm({ ...form, timezone: e.target.value });
                  setSavedNotice(false);
                }}
                className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
              >
                <option value="America/Los_Angeles">Pacific Time (PT)</option>
                <option value="America/Denver">Mountain Time (MT)</option>
                <option value="America/Chicago">Central Time (CT)</option>
                <option value="America/New_York">Eastern Time (ET)</option>
                <option value="Europe/London">London (GMT/BST)</option>
                <option value="Asia/Kolkata">India Standard Time (IST)</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.requireApproval}
                onChange={(e) => {
                  setForm({ ...form, requireApproval: e.target.checked });
                  setSavedNotice(false);
                }}
                className="mt-1 h-4 w-4 rounded border-[#D4D4D8] accent-[#4F46E5]"
              />
              <span>
                <span className="block text-[13.5px] font-medium text-[#111113]">
                  Require approval before scheduling
                </span>
                <span className="block text-[12.5px] text-[#71717A]">
                  Always show a message preview with edit, approve, and cancel controls.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.skipWeekends}
                onChange={(e) => {
                  setForm({ ...form, skipWeekends: e.target.checked });
                  setSavedNotice(false);
                }}
                className="mt-1 h-4 w-4 rounded border-[#D4D4D8] accent-[#4F46E5]"
              />
              <span>
                <span className="block text-[13.5px] font-medium text-[#111113]">
                  Avoid weekend deliveries
                </span>
                <span className="block text-[12.5px] text-[#71717A]">
                  Automatically shift unscheduled weekend reminders to Monday morning.
                </span>
              </span>
            </label>
          </div>
        </section>

        {/* Save Bar */}
        <div className="flex items-center justify-between gap-4 pt-4 border-t border-[#EFEFF1]">
          <div className="min-h-[20px]">
            {savedNotice && (
              <p
                role="status"
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#15803D]"
              >
                <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
                Settings saved
              </p>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-[#4F46E5] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#4338CA] transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
