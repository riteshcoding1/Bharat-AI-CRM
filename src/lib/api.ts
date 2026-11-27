import type {
  ActivityItem,
  BootstrapPayload,
  Customer,
  PreparedReminderDraft,
  Reminder,
  WorkspaceSettings,
} from '../types';
import { localStore } from './localStore';
import type { CustomerInput, ReminderInput } from './voiceAgent';

class HttpStatusError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let useLocalMode = false;

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });

  const contentType = res.headers.get('content-type') ?? '';
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      try {
        const payload = await res.json();
        if (payload?.error) message = payload.error;
      } catch {
        // ignore json parse error
      }
    }
    throw new HttpStatusError(res.status, message);
  }

  // If an auth proxy returned HTML (e.g., cookie redirect) instead of JSON, treat as fallback trigger
  if (!contentType.includes('application/json')) {
    throw new HttpStatusError(403, 'Unexpected non-JSON response');
  }

  return (await res.json()) as T;
}

function shouldFallbackToLocal(err: unknown): boolean {
  if (err instanceof HttpStatusError) {
    return err.status === 401 || err.status === 403 || err.status === 404 || err.status >= 500;
  }
  return err instanceof TypeError;
}

async function withFallback<T>(remoteCall: () => Promise<T>, localCall: () => T): Promise<T> {
  if (useLocalMode) {
    return localCall();
  }
  try {
    return await remoteCall();
  } catch (err) {
    if (shouldFallbackToLocal(err)) {
      useLocalMode = true;
      return localCall();
    }
    throw err;
  }
}

export const api = {
  bootstrap: () =>
    withFallback(
      async () => {
        const data = await requestJson<BootstrapPayload>('/api/bootstrap');
        localStore.syncFromServer(data);
        return data;
      },
      () => localStore.bootstrap()
    ),

  prepareAgentDraft: (command: string) =>
    withFallback(
      () =>
        requestJson<{ draft: PreparedReminderDraft; activity: ActivityItem }>('/api/agent/prepare', {
          method: 'POST',
          body: JSON.stringify({ command }),
        }),
      () => localStore.prepareAgentDraft(command)
    ),

  createCustomer: (input: CustomerInput) =>
    withFallback(
      () =>
        requestJson<{ customer: Customer; activity: ActivityItem }>('/api/customers', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      () => localStore.createCustomer(input)
    ),

  updateCustomer: (id: string, input: Partial<CustomerInput>) =>
    withFallback(
      () =>
        requestJson<{ customer: Customer; activity: ActivityItem }>(`/api/customers/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(input),
        }),
      () => localStore.updateCustomer(id, input)
    ),

  deleteCustomer: (id: string) =>
    withFallback(
      () =>
        requestJson<{ deletedId: string; activity: ActivityItem }>(`/api/customers/${id}`, {
          method: 'DELETE',
        }),
      () => localStore.deleteCustomer(id)
    ),

  createReminder: (input: ReminderInput) =>
    withFallback(
      () =>
        requestJson<{ reminder: Reminder; activity: ActivityItem }>('/api/reminders', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      () => localStore.createReminder(input)
    ),

  updateReminder: (id: string, input: Partial<ReminderInput>) =>
    withFallback(
      () =>
        requestJson<{ reminder: Reminder; activity: ActivityItem }>(`/api/reminders/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(input),
        }),
      () => localStore.updateReminder(id, input)
    ),

  deleteReminder: (id: string) =>
    withFallback(
      () =>
        requestJson<{ deletedId: string; activity: ActivityItem }>(`/api/reminders/${id}`, {
          method: 'DELETE',
        }),
      () => localStore.deleteReminder(id)
    ),

  updateSettings: (settings: WorkspaceSettings) =>
    withFallback(
      () =>
        requestJson<{ settings: WorkspaceSettings; activity: ActivityItem }>('/api/settings', {
          method: 'PUT',
          body: JSON.stringify(settings),
        }),
      () => localStore.updateSettings(settings)
    ),
};
