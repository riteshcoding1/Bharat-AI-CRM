import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Check,
  Loader2,
  Mic,
  Pencil,
  RotateCcw,
  Square,
} from 'lucide-react';
import type {
  AgentExecutionStep,
  DeliveryChannel,
  PreparedReminderDraft,
  Reminder,
  WorkspaceSettings,
} from '../types';
import { formatScheduleLabel, validateReminderInput } from '../lib/voiceAgent';
import { getDynamicGreeting } from '../lib/greetings';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface HomeViewProps {
  settings: WorkspaceSettings;
  followupCount: number;
  scheduledCount: number;
  prefilledCommand: string;
  onClearPrefilledCommand: () => void;
  onPrepareDraft: (command: string) => Promise<PreparedReminderDraft>;
  onApproveReminder: (draft: PreparedReminderDraft) => Promise<Reminder>;
  onGoToReminders: () => void;
}

const SUGGESTED_COMMANDS = [
  'Remind Sarah Chen about invoice #1042 tomorrow at 9 AM',
  'Send a renewal follow-up to Marcus Vance on Friday via email',
  'Schedule a quick check-in SMS with Priya Patel at 3 PM',
  'Remind David Kim about the Q4 onboarding review next Monday',
];

function toDatetimeLocalValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function formatRecordingTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function nextInitialGreetingIndex(): number {
  try {
    const key = 'bharat_ai_crm_greeting_idx';
    const prev = Number.parseInt(window.sessionStorage.getItem(key) ?? '-1', 10);
    const next = Number.isNaN(prev) ? 0 : prev + 1;
    window.sessionStorage.setItem(key, String(next));
    return next;
  } catch {
    return 0;
  }
}

export function HomeView({
  settings,
  followupCount,
  scheduledCount,
  prefilledCommand,
  onClearPrefilledCommand,
  onPrepareDraft,
  onApproveReminder,
  onGoToReminders,
}: HomeViewProps) {
  const [greetingIndex, setGreetingIndex] = useState<number>(() => nextInitialGreetingIndex());
  const [commandInput, setCommandInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [liveTranscript, setLiveTranscript] = useState('');

  const [activeCommand, setActiveCommand] = useState<string | null>(null);
  const [steps, setSteps] = useState<AgentExecutionStep[]>([]);
  const [draft, setDraft] = useState<PreparedReminderDraft | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editRecipient, setEditRecipient] = useState('');
  const [editChannel, setEditChannel] = useState<DeliveryChannel>('email');
  const [editScheduledLocal, setEditScheduledLocal] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editMessage, setEditMessage] = useState('');
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});

  const [isApproving, setIsApproving] = useState(false);
  const [approvedReminder, setApprovedReminder] = useState<Reminder | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const timersRef = useRef<number[]>([]);
  const runIdRef = useRef(0);

  // Sync prefilled command when navigated from Customer detail drawer
  useEffect(() => {
    if (prefilledCommand) {
      setCommandInput(prefilledCommand);
      onClearPrefilledCommand();
      inputRef.current?.focus();
    }
  }, [prefilledCommand, onClearPrefilledCommand]);

  // Recording clock
  useEffect(() => {
    if (!isListening) {
      setRecordingSeconds(0);
      return;
    }
    const interval = window.setInterval(() => {
      setRecordingSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isListening]);

  // Cleanup timers and speech recognition on unmount
  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      recognitionRef.current?.stop();
    };
  }, []);

  const clearScheduledTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const resetSession = () => {
    runIdRef.current += 1;
    clearScheduledTimers();
    setActiveCommand(null);
    setSteps([]);
    setDraft(null);
    setRunError(null);
    setIsEditing(false);
    setEditErrors({});
    setApprovedReminder(null);
    setVoiceNotice(null);
    setLiveTranscript('');
  };

  const executeCommand = async (rawText: string) => {
    const cleaned = rawText.trim();
    if (!cleaned) return;

    const currentRunId = ++runIdRef.current;
    clearScheduledTimers();
    setVoiceNotice(null);
    setRunError(null);
    setApprovedReminder(null);
    setIsEditing(false);
    setEditErrors({});
    setDraft(null);
    setActiveCommand(cleaned);
    setCommandInput('');

    // Initial skeleton steps so timeline appears immediately
    setSteps([
      {
        id: 'understand',
        label: 'Understanding command',
        detail: 'Analyzing recipient, timing, and intent',
        status: 'active',
      },
      {
        id: 'lookup',
        label: 'Looking up customer',
        detail: 'Searching workspace directory',
        status: 'pending',
      },
      {
        id: 'history',
        label: 'Checking recent history',
        detail: 'Reviewing prior reminders and invoices',
        status: 'pending',
      },
      {
        id: 'draft',
        label: 'Preparing reminder draft',
        detail: 'Composing message preview',
        status: 'pending',
      },
    ]);

    try {
      const prepared = await onPrepareDraft(cleaned);
      if (runIdRef.current !== currentRunId) return;

      const stepList = prepared.steps;
      // Progressive timeline reveal so each stage is clearly legible (~220ms cadence)
      stepList.forEach((_, idx) => {
        const timerId = window.setTimeout(() => {
          if (runIdRef.current !== currentRunId) return;
          setSteps(
            stepList.map((s, sIdx) => ({
              id: s.id,
              label: s.label,
              detail: sIdx <= idx ? s.detail : 'Waiting...',
              status: sIdx < idx ? 'completed' : sIdx === idx ? 'active' : 'pending',
            }))
          );
        }, idx * 220);
        timersRef.current.push(timerId);
      });

      const finalTimer = window.setTimeout(() => {
        if (runIdRef.current !== currentRunId) return;
        setSteps(
          stepList.map((s) => ({
            id: s.id,
            label: s.label,
            detail: s.detail,
            status: 'completed',
          }))
        );
        setDraft(prepared);
      }, stepList.length * 220 + 160);
      timersRef.current.push(finalTimer);
    } catch (err) {
      if (runIdRef.current !== currentRunId) return;
      setRunError(err instanceof Error ? err.message : 'Unable to process command.');
      setSteps([]);
    }
  };

  const handleToggleMicrophone = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      if (liveTranscript.trim()) {
        const spoken = liveTranscript.trim();
        setLiveTranscript('');
        void executeCommand(spoken);
      }
      return;
    }

    setVoiceNotice(null);
    setLiveTranscript('');

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechCtor) {
      setVoiceNotice(
        'Voice capture is not supported in this browser. Type a command below or select an example.'
      );
      inputRef.current?.focus();
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.lang = settings.voiceLanguage || 'en-US';
      recognition.interimResults = true;
      recognition.continuous = false;

      let finalTranscript = '';

      recognition.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += piece;
          } else {
            interim += piece;
          }
        }
        const combined = (finalTranscript || interim).trim();
        setLiveTranscript(combined);
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceNotice(
            'Microphone access was blocked. Allow microphone permission or type your command below.'
          );
        } else if (event.error === 'no-speech') {
          setVoiceNotice('No speech was detected. Try speaking again or type a command below.');
        } else {
          setVoiceNotice('Unable to start voice capture. Type a command below or pick an example.');
        }
        inputRef.current?.focus();
      };

      recognition.onend = () => {
        setIsListening(false);
        if (finalTranscript.trim()) {
          const spoken = finalTranscript.trim();
          setLiveTranscript('');
          void executeCommand(spoken);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      setVoiceNotice('Microphone input is unavailable. Type a command below or select an example.');
      inputRef.current?.focus();
    }
  };

  const handleFormSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!commandInput.trim()) return;
    void executeCommand(commandInput);
  };

  const handleStartEdit = () => {
    if (!draft) return;
    setEditRecipient(draft.recipientContact);
    setEditChannel(draft.channel);
    setEditScheduledLocal(toDatetimeLocalValue(draft.scheduledFor));
    setEditSubject(draft.subject);
    setEditMessage(draft.message);
    setEditErrors({});
    setIsEditing(true);
  };

  const handleSaveEdit = () => {
    if (!draft) return;
    const parsedDate = editScheduledLocal ? new Date(editScheduledLocal) : new Date(NaN);
    const iso = Number.isNaN(parsedDate.getTime()) ? '' : parsedDate.toISOString();

    const errors = validateReminderInput({
      customerName: draft.customerName,
      recipientContact: editRecipient,
      channel: editChannel,
      subject: editSubject,
      message: editMessage,
      scheduledFor: iso,
    });

    if (Object.keys(errors).length > 0) {
      setEditErrors(errors);
      return;
    }

    setDraft({
      ...draft,
      recipientContact: editRecipient.trim(),
      channel: editChannel,
      subject: editSubject.trim() || draft.subject,
      message: editMessage.trim(),
      scheduledFor: iso,
      scheduledLabel: formatScheduleLabel(parsedDate, new Date()),
    });
    setIsEditing(false);
    setEditErrors({});
  };

  const handleApprove = async () => {
    if (!draft) return;
    setIsApproving(true);
    setRunError(null);
    try {
      const saved = await onApproveReminder(draft);
      setApprovedReminder(saved);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Failed to schedule reminder.');
    } finally {
      setIsApproving(false);
    }
  };

  const hasActiveRun = Boolean(activeCommand);

  // Gently cycle greeting while idle on Home (paused while listening or typing)
  useEffect(() => {
    if (hasActiveRun || isListening || commandInput.trim().length > 0) return;
    const interval = window.setInterval(() => {
      setGreetingIndex((prev) => prev + 1);
    }, 9000);
    return () => window.clearInterval(interval);
  }, [hasActiveRun, isListening, commandInput]);

  const greeting = useMemo(
    () =>
      getDynamicGreeting({
        senderName: settings.senderName,
        followupCount,
        scheduledCount,
        variantIndex: greetingIndex,
      }),
    [settings.senderName, followupCount, scheduledCount, greetingIndex]
  );

  return (
    <div className="min-h-[calc(100vh-52px)] lg:min-h-screen flex flex-col">
      <div
        className={`w-full max-w-[660px] mx-auto px-5 sm:px-8 flex-1 flex flex-col ${
          hasActiveRun ? 'pt-7 pb-12' : 'justify-center py-12'
        }`}
      >
        {/* Hero / Voice Assistant Focal Section */}
        {!hasActiveRun ? (
          <section
            aria-labelledby="voice-heading"
            className="flex flex-col items-center text-center"
          >
            <p className="text-[12.5px] font-medium text-[#71717A] tabular-nums">
              {greeting.contextLine}
            </p>

            <div className="mt-2.5 min-h-[78px] sm:min-h-[82px] flex flex-col items-center justify-start">
              <div key={greeting.id} className="animate-greeting-enter flex flex-col items-center">
                <h1
                  id="voice-heading"
                  className="font-display text-[28px] sm:text-[34px] font-semibold tracking-[-0.03em] text-[#111113] text-balance leading-[1.18]"
                >
                  {greeting.prefix}
                  <span className="text-[#4F46E5]">{greeting.highlightName}</span>
                  {greeting.suffix}
                </h1>
                <p className="mt-2 text-[15px] text-[#52525B] max-w-md text-balance leading-relaxed">
                  {greeting.subtitle}
                </p>
              </div>
            </div>

            {/* Prominent, calm, tactile microphone button */}
            <div className="mt-8 flex flex-col items-center">
              <button
                type="button"
                onClick={handleToggleMicrophone}
                aria-label={isListening ? 'Stop voice recording' : 'Start voice command'}
                aria-pressed={isListening}
                className={`group inline-flex h-20 w-20 items-center justify-center rounded-full transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 ${
                  isListening
                    ? 'bg-[#4F46E5] text-white ring-8 ring-[#EEF2FF]'
                    : 'bg-[#111113] text-white ring-8 ring-[#F4F4F5] hover:bg-[#27272A] hover:ring-[#EAEAEF]'
                }`}
              >
                {isListening ? (
                  <Square className="h-5 w-5 fill-current" strokeWidth={1.75} />
                ) : (
                  <Mic className="h-7 w-7" strokeWidth={1.75} />
                )}
              </button>

              <div className="mt-3.5 min-h-[20px] text-[13px] text-[#71717A]">
                {isListening ? (
                  <span className="font-mono tabular-nums text-[#4F46E5]">
                    {formatRecordingTimer(recordingSeconds)} · Listening… click to finish
                  </span>
                ) : (
                  <span>Click to speak</span>
                )}
              </div>

              {liveTranscript && (
                <p className="mt-2 max-w-lg text-[14px] text-[#111113] italic">
                  “{liveTranscript}”
                </p>
              )}

              {voiceNotice && (
                <p
                  role="status"
                  className="mt-2.5 max-w-md text-[13px] text-[#52525B] bg-[#FAFAFA] border border-[#E6E6E8] rounded-md px-3.5 py-2"
                >
                  {voiceNotice}
                </p>
              )}
            </div>

            {/* Simple text input */}
            <form onSubmit={handleFormSubmit} className="mt-7 w-full">
              <label htmlFor="voice-command-input" className="sr-only">
                Type a voice command
              </label>
              <div className="flex items-center gap-2 rounded-lg border border-[#E4E4E7] bg-white px-3.5 py-2 transition-colors focus-within:border-[#4F46E5]">
                <input
                  ref={inputRef}
                  id="voice-command-input"
                  type="text"
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  placeholder="Remind Sarah Chen about invoice #1042 tomorrow at 9 AM…"
                  className="w-full bg-transparent text-[14px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none py-1"
                />
                <button
                  type="submit"
                  disabled={!commandInput.trim()}
                  aria-label="Run command"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#111113] text-white transition-colors hover:bg-[#27272A] disabled:bg-[#E4E4E7] disabled:text-[#A1A1AA] disabled:cursor-not-allowed"
                >
                  <ArrowUp className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>
            </form>
          </section>
        ) : (
          <section aria-labelledby="voice-heading" className="w-full">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#EFEFF1]">
              <div>
                <h1
                  id="voice-heading"
                  className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[#111113]"
                >
                  Voice Assistant
                </h1>
                <p className="text-[12.5px] text-[#71717A]">
                  Review the prepared reminder before scheduling.
                </p>
              </div>
              <button
                type="button"
                onClick={resetSession}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#3F3F46] hover:bg-[#F5F5F6] hover:text-[#111113] transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                New command
              </button>
            </div>

            {/* Compact follow-up voice/text composer */}
            <form onSubmit={handleFormSubmit} className="mt-4 flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleToggleMicrophone}
                aria-label={isListening ? 'Stop voice recording' : 'Start voice command'}
                aria-pressed={isListening}
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                  isListening
                    ? 'bg-[#4F46E5] text-white ring-4 ring-[#EEF2FF]'
                    : 'bg-[#111113] text-white hover:bg-[#27272A]'
                }`}
              >
                {isListening ? (
                  <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.75} />
                ) : (
                  <Mic className="h-4 w-4" strokeWidth={1.75} />
                )}
              </button>
              <label htmlFor="voice-command-input" className="sr-only">
                Type a voice command
              </label>
              <div className="flex-1 flex items-center gap-2 rounded-lg border border-[#E4E4E7] bg-white px-3 py-1.5 transition-colors focus-within:border-[#4F46E5]">
                <input
                  ref={inputRef}
                  id="voice-command-input"
                  type="text"
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  placeholder="Try another command…"
                  className="w-full bg-transparent text-[13.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none py-0.5"
                />
                <button
                  type="submit"
                  disabled={!commandInput.trim()}
                  aria-label="Run command"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#111113] text-white transition-colors hover:bg-[#27272A] disabled:bg-[#E4E4E7] disabled:text-[#A1A1AA] disabled:cursor-not-allowed"
                >
                  <ArrowUp className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </div>
            </form>

            {(isListening || voiceNotice) && (
              <div className="mt-2 text-[12.5px] text-[#71717A]">
                {isListening && (
                  <span className="font-mono tabular-nums text-[#4F46E5]">
                    {formatRecordingTimer(recordingSeconds)} · Listening…
                    {liveTranscript ? ` “${liveTranscript}”` : ''}
                  </span>
                )}
                {voiceNotice && <p role="status">{voiceNotice}</p>}
              </div>
            )}
          </section>
        )}

        {/* Suggested Voice Commands (shown when idle) */}
        {!hasActiveRun && (
          <section aria-labelledby="suggested-commands-heading" className="mt-8 w-full">
            <h2
              id="suggested-commands-heading"
              className="text-[12.5px] font-medium text-[#71717A] mb-2.5 text-left"
            >
              Suggested commands
            </h2>
            <div className="divide-y divide-[#F0F0F2] rounded-lg border border-[#E6E6E8] bg-white overflow-hidden">
              {SUGGESTED_COMMANDS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void executeCommand(suggestion)}
                  className="group w-full flex items-center justify-between gap-4 px-4 py-3 text-left text-[13.5px] leading-snug text-[#3F3F46] hover:bg-[#FAFAFA] hover:text-[#111113] transition-colors"
                >
                  <span className="sm:truncate">{suggestion}</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-[#A1A1AA] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#52525B]"
                    strokeWidth={1.75}
                  />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Active Agent Interaction: Execution Timeline + Message Preview */}
        {hasActiveRun && (
          <section aria-label="Agent execution" className="mt-6 w-full space-y-5">
            {/* Active command summary */}
            <div>
              <p className="text-[12px] font-medium text-[#71717A]">Command</p>
              <p className="mt-0.5 text-[14.5px] font-medium text-[#111113]">
                “{activeCommand}”
              </p>
            </div>

            {runError && (
              <div
                role="alert"
                className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13.5px] text-[#B91C1C]"
              >
                {runError}
              </div>
            )}

            {/* Execution Timeline */}
            {steps.length > 0 && (
              <div aria-label="Execution timeline" className="pl-1">
                <ol className="space-y-3.5">
                  {steps.map((step, index) => {
                    const isLast = index === steps.length - 1;
                    return (
                      <li key={step.id} className="relative flex items-start gap-3">
                        {!isLast && (
                          <span
                            aria-hidden="true"
                            className={`absolute left-[9px] top-5 h-[calc(100%-2px)] w-px ${
                              step.status === 'completed' ? 'bg-[#D4D4D8]' : 'bg-[#EFEFF1]'
                            }`}
                          />
                        )}
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border ${
                            step.status === 'completed'
                              ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                              : step.status === 'active'
                                ? 'border-[#C7D2FE] bg-[#EEF2FF] text-[#4F46E5]'
                                : 'border-[#E4E4E7] bg-white text-[#D4D4D8]'
                          }`}
                        >
                          {step.status === 'completed' ? (
                            <Check className="h-3 w-3" strokeWidth={2.25} />
                          ) : step.status === 'active' ? (
                            <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
                          ) : (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#D4D4D8]" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1 pb-0.5">
                          <p
                            className={`text-[13.5px] leading-snug ${
                              step.status === 'pending'
                                ? 'text-[#A1A1AA]'
                                : 'text-[#111113] font-medium'
                            }`}
                          >
                            {step.label}
                          </p>
                          <p
                            className={`mt-0.5 text-[12.5px] leading-snug ${
                              step.status === 'pending' ? 'text-[#D4D4D8]' : 'text-[#71717A]'
                            }`}
                          >
                            {step.detail}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            {/* Simple Reminder Message Preview */}
            {draft && !approvedReminder && (
              <div
                aria-label="Reminder preview"
                className="rounded-lg border border-[#E6E6E8] bg-white overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEFF1] px-5 py-3.5 bg-[#FAFAFA]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[#52525B]">
                    <span className="font-medium text-[#111113]">To: {draft.customerName}</span>
                    <span aria-hidden="true" className="text-[#D4D4D8]">
                      ·
                    </span>
                    <span className="font-mono text-[12px] text-[#52525B]">
                      {draft.recipientContact}
                    </span>
                    <span aria-hidden="true" className="text-[#D4D4D8]">
                      ·
                    </span>
                    <span>{draft.channel === 'email' ? 'Email' : 'SMS'}</span>
                    <span aria-hidden="true" className="text-[#D4D4D8]">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-[12px] text-[#52525B]">
                      {draft.scheduledLabel}
                    </span>
                  </div>
                </div>

                {!isEditing ? (
                  <div className="px-5 py-4 space-y-2.5">
                    {draft.channel === 'email' && (
                      <p className="text-[14px] font-medium text-[#111113]">{draft.subject}</p>
                    )}
                    <p className="text-[14px] leading-relaxed text-[#3F3F46] whitespace-pre-line">
                      {draft.message}
                    </p>
                  </div>
                ) : (
                  <div className="px-5 py-4 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label
                          htmlFor="draft-recipient-input"
                          className="block text-[12px] font-medium text-[#52525B] mb-1"
                        >
                          Recipient contact
                        </label>
                        <input
                          id="draft-recipient-input"
                          type="text"
                          value={editRecipient}
                          onChange={(e) => setEditRecipient(e.target.value)}
                          className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                        />
                        {editErrors.recipientContact && (
                          <p className="mt-1 text-[12px] text-[#B91C1C]">
                            {editErrors.recipientContact}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="draft-schedule-input"
                          className="block text-[12px] font-medium text-[#52525B] mb-1"
                        >
                          Scheduled time
                        </label>
                        <input
                          id="draft-schedule-input"
                          type="datetime-local"
                          value={editScheduledLocal}
                          onChange={(e) => setEditScheduledLocal(e.target.value)}
                          className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13.5px] font-mono tabular-nums text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                        />
                        {editErrors.scheduledFor && (
                          <p className="mt-1 text-[12px] text-[#B91C1C]">
                            {editErrors.scheduledFor}
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <span className="block text-[12px] font-medium text-[#52525B] mb-1">
                        Channel
                      </span>
                      <div className="inline-flex rounded-md border border-[#E4E4E7] bg-[#FAFAFA] p-0.5">
                        {(['email', 'sms'] as DeliveryChannel[]).map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => setEditChannel(ch)}
                            className={`rounded px-3 py-1 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                              editChannel === ch
                                ? 'bg-white text-[#111113] border border-[#E4E4E7]'
                                : 'text-[#52525B] hover:text-[#111113] border border-transparent'
                            }`}
                          >
                            {ch === 'email' ? 'Email' : 'SMS'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {editChannel === 'email' && (
                      <div>
                        <label
                          htmlFor="draft-subject-input"
                          className="block text-[12px] font-medium text-[#52525B] mb-1"
                        >
                          Subject
                        </label>
                        <input
                          id="draft-subject-input"
                          type="text"
                          value={editSubject}
                          onChange={(e) => setEditSubject(e.target.value)}
                          className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13.5px] text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                        />
                        {editErrors.subject && (
                          <p className="mt-1 text-[12px] text-[#B91C1C]">{editErrors.subject}</p>
                        )}
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="draft-message-input"
                        className="block text-[12px] font-medium text-[#52525B] mb-1"
                      >
                        Message
                      </label>
                      <textarea
                        id="draft-message-input"
                        rows={5}
                        value={editMessage}
                        onChange={(e) => setEditMessage(e.target.value)}
                        className="w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-2 text-[13.5px] leading-relaxed text-[#111113] focus:border-[#4F46E5] focus:outline-none"
                      />
                      {editErrors.message && (
                        <p className="mt-1 text-[12px] text-[#B91C1C]">{editErrors.message}</p>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFEFF1] bg-[#FAFAFA] px-5 py-3">
                  {!isEditing ? (
                    <>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={resetSession}
                          className="rounded-md px-3 py-1.5 text-[13px] font-medium text-[#52525B] hover:bg-[#EFEFF1] hover:text-[#111113] transition-colors whitespace-nowrap"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleStartEdit}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13px] font-medium text-[#111113] hover:bg-[#F5F5F6] transition-colors whitespace-nowrap"
                        >
                          <Pencil className="h-3.5 w-3.5 text-[#52525B]" strokeWidth={1.75} />
                          Edit
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleApprove()}
                        disabled={isApproving}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#4F46E5] px-4 py-1.5 text-[13px] font-medium text-white hover:bg-[#4338CA] transition-colors disabled:opacity-60 whitespace-nowrap"
                      >
                        {isApproving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
                        ) : (
                          <Check className="h-3.5 w-3.5" strokeWidth={2} />
                        )}
                        Approve &amp; Schedule
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditing(false);
                          setEditErrors({});
                        }}
                        className="rounded-md px-3 py-1.5 text-[13px] font-medium text-[#52525B] hover:bg-[#EFEFF1] hover:text-[#111113] transition-colors whitespace-nowrap"
                      >
                        Discard edits
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveEdit}
                        className="rounded-md bg-[#111113] px-4 py-1.5 text-[13px] font-medium text-white hover:bg-[#27272A] transition-colors whitespace-nowrap"
                      >
                        Save changes
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Confirmation state after approval */}
            {approvedReminder && (
              <div
                role="status"
                className="rounded-lg border border-[#E6E6E8] bg-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]">
                    <Check className="h-3 w-3" strokeWidth={2.25} />
                  </span>
                  <div>
                    <p className="text-[14px] font-medium text-[#111113]">
                      Reminder scheduled for {approvedReminder.customerName}
                    </p>
                    <p className="mt-0.5 text-[13px] text-[#52525B]">
                      {approvedReminder.channel === 'email' ? 'Email' : 'SMS'} ·{' '}
                      <span className="font-mono tabular-nums text-[12.5px]">
                        {approvedReminder.scheduledLabel}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={resetSession}
                    className="rounded-md border border-[#E4E4E7] bg-white px-3 py-1.5 text-[13px] font-medium text-[#111113] hover:bg-[#F5F5F6] transition-colors whitespace-nowrap"
                  >
                    New command
                  </button>
                  <button
                    type="button"
                    onClick={onGoToReminders}
                    className="rounded-md bg-[#111113] px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#27272A] transition-colors whitespace-nowrap"
                  >
                    View reminders
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
