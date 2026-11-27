export type NavPage = 'home' | 'customers' | 'reminders' | 'activity' | 'settings';

export type DeliveryChannel = 'email' | 'sms';

export type CustomerStatus = 'active' | 'needs_followup' | 'inactive';

export type ReminderStatus = 'scheduled' | 'sent' | 'draft' | 'cancelled';

export type ActivityCategory = 'voice' | 'reminder' | 'customer' | 'settings';

export type MessageTone = 'concise' | 'warm' | 'formal';

export interface Customer {
  id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  preferredChannel: DeliveryChannel;
  status: CustomerStatus;
  openInvoice?: string;
  openBalance?: number;
  lastContactedAt: string;
  notes: string;
  createdAt: string;
}

export interface Reminder {
  id: string;
  customerId: string | null;
  customerName: string;
  recipientContact: string;
  channel: DeliveryChannel;
  subject: string;
  message: string;
  scheduledFor: string; // ISO string
  scheduledLabel: string;
  status: ReminderStatus;
  sourceCommand?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityItem {
  id: string;
  category: ActivityCategory;
  title: string;
  detail: string;
  actor: string;
  timestamp: string; // ISO string
}

export interface WorkspaceSettings {
  workspaceName: string;
  senderName: string;
  senderEmail: string;
  defaultChannel: DeliveryChannel;
  tone: MessageTone;
  defaultSendTime: string; // "09:00"
  timezone: string;
  requireApproval: boolean;
  skipWeekends: boolean;
  voiceLanguage: string;
}

export type ExecutionStepStatus = 'pending' | 'active' | 'completed';

export interface AgentExecutionStep {
  id: string;
  label: string;
  detail: string;
  status: ExecutionStepStatus;
}

export interface PreparedReminderDraft {
  command: string;
  customerId: string | null;
  customerName: string;
  company: string;
  recipientContact: string;
  channel: DeliveryChannel;
  subject: string;
  message: string;
  scheduledFor: string;
  scheduledLabel: string;
  matchedCustomer: boolean;
  steps: Array<{ id: string; label: string; detail: string }>;
}

export interface BootstrapPayload {
  customers: Customer[];
  reminders: Reminder[];
  activity: ActivityItem[];
  settings: WorkspaceSettings;
}
