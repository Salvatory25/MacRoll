import { supabase } from '@/lib/supabase/client';
import { createIdempotencyKey, maskPhoneNumber } from '@/lib/utils';
import type { LanguageCode } from '@/types/database';

export type SmsEventCategory =
  | 'otp'
  | 'verification'
  | 'registration'
  | 'onboarding'
  | 'payroll'
  | 'payslip'
  | 'leave'
  | 'loan'
  | 'hr'
  | 'subscription'
  | 'admin';

export type SwalaAcceptanceState = 'ACCEPTED' | 'DEFINITELY_NOT_ACCEPTED' | 'UNKNOWN';

export interface SmsDispatchPayload {
  companyId?: string | null;
  recipient: string;
  category: SmsEventCategory;
  templateKey?: string;
  language?: LanguageCode;
  message: string;
  idempotencyKey?: string;
  isSecurityCritical?: boolean;
  senderId?: string;
}

export interface BulkSmsDispatchPayload {
  companyId: string;
  category: SmsEventCategory;
  campaignName?: string;
  message: string;
  recipients: Array<string | { to: string; [key: string]: string | number }>;
  idempotencyKey?: string;
  scheduledAt?: string | null;
  senderId?: string;
}

export interface SmsDispatchResponse {
  ok: boolean;
  status: 'submitted' | 'failed' | 'skipped' | 'deduplicated';
  logId?: string;
  providerRef?: string | null;
  providerCode?: string;
  errorCode?: string | null;
  acceptanceState?: SwalaAcceptanceState;
  idempotentReplay?: boolean;
  error?: string;
  attempts: number;
}

export interface SwalaBalanceResponse {
  success: boolean;
  mode: 'live' | 'sandbox';
  data: {
    balance: string | number;
    currency: 'SMS';
    countries?: Array<{
      wallet_uid: string;
      country: string;
      calling_code: string | null;
      balance: string;
    }>;
    daily_limit?: {
      daily_message_limit?: number;
      messages_today?: number;
      messages_left_today?: number;
      resets_at?: string;
    } | string | null;
  };
}

export interface SwalaSenderIdItem {
  uid?: string;
  sender_id?: string;
  name?: string;
  status?: 'pending' | 'approved' | 'rejected' | 'suspended';
  is_usable?: boolean;
  rejection_reason?: string | null;
}

export type SmsTransport = (
  payload: Required<Pick<SmsDispatchPayload, 'recipient' | 'category' | 'message' | 'idempotencyKey'>> &
    SmsDispatchPayload,
) => Promise<{
  status: number;
  body: Record<string, unknown>;
}>;

/**
 * Cleans common non-GSM-7 characters (smart quotes, em-dashes, non-breaking & zero-width spaces)
 * so SwalaSMS bills at 160-char GSM-7 segments instead of 70-char Unicode segments.
 */
export function normalizeGsm7Text(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
}

export function renderSmsTemplate(template: string, variables: Record<string, string | number>): string {
  return normalizeGsm7Text(
    template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
      const val = variables[key];
      return val === undefined ? '' : String(val);
    }),
  );
}

export function sanitizeSmsForLog(category: SmsEventCategory, message: string): string {
  if (category === 'otp' || category === 'verification') {
    return '[REDACTED SECURITY OTP]';
  }
  return normalizeGsm7Text(message).slice(0, 140);
}

export function calculateBackoffMs(attempt: number, baseMs = 500): number {
  return Math.min(30_000, baseMs * Math.pow(2, Math.max(0, attempt - 1)));
}

/**
 * Reusable MacTech / SwalaSMS Dispatcher with:
 * - Stable Idempotency-Key preservation across UNKNOWN (503) retries
 * - Immediate halt on DEFINITELY_NOT_ACCEPTED (401/403/409/422, DAILY_LIMIT_REACHED, IDEMPOTENCY_CONFLICT)
 * - Accurate 'submitted' reporting on SwalaSMS 202 Accepted (never prematurely 'delivered')
 * - GSM-7 text normalization to minimize segment credit usage
 */
export class MacTechSmsDispatcher {
  private readonly processedKeys = new Map<string, SmsDispatchResponse>();

  constructor(
    private readonly transport: SmsTransport,
    private readonly options: { maxRetries?: number; baseBackoffMs?: number; sleep?: (ms: number) => Promise<void> } = {},
  ) {}

  async dispatch(payload: SmsDispatchPayload): Promise<SmsDispatchResponse> {
    const idempotencyKey = payload.idempotencyKey ?? createIdempotencyKey(`sms-${payload.category}`);

    const cached = this.processedKeys.get(idempotencyKey);
    if (cached) {
      return { ...cached, status: 'deduplicated', idempotentReplay: true };
    }

    const cleanedRecipient = payload.recipient.replace(/\s+/g, '');
    if (!cleanedRecipient || !/^\+?[0-9]{9,15}$/.test(cleanedRecipient)) {
      return {
        ok: false,
        status: 'failed',
        acceptanceState: 'DEFINITELY_NOT_ACCEPTED',
        error: `Invalid E.164 recipient phone format (${maskPhoneNumber(payload.recipient)})`,
        attempts: 0,
      };
    }

    const cleanMessage = normalizeGsm7Text(payload.message);
    if (!cleanMessage || cleanMessage.length > 1600) {
      return {
        ok: false,
        status: 'failed',
        acceptanceState: 'DEFINITELY_NOT_ACCEPTED',
        error: 'SMS body must be between 1 and 1600 characters.',
        attempts: 0,
      };
    }

    const maxRetries = this.options.maxRetries ?? 3;
    const baseBackoffMs = this.options.baseBackoffMs ?? 250;
    const sleep = this.options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));

    let lastError = 'SwalaSMS provider request failed';
    let lastCode = 'UNKNOWN';
    let lastErrorCode: string | null = null;
    let lastAcceptanceState: SwalaAcceptanceState = 'UNKNOWN';

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        // CRITICAL SwalaSMS rule: retries MUST reuse the EXACT SAME idempotencyKey
        const res = await this.transport({
          ...payload,
          recipient: cleanedRecipient,
          message: cleanMessage,
          idempotencyKey,
        });

        const acceptanceState = (res.body.acceptance_state as SwalaAcceptanceState | undefined) ?? undefined;
        const errorCode = typeof res.body.error_code === 'string' ? res.body.error_code : null;

        if (res.status === 202 || (res.status >= 200 && res.status < 300)) {
          if (res.body.skipped) {
            return { ok: true, status: 'skipped', attempts: attempt };
          }
          const isReplay = Boolean(res.body.deduplicated || res.body.idempotent_replay);
          const result: SmsDispatchResponse = {
            ok: true,
            status: isReplay ? 'deduplicated' : 'submitted',
            logId: typeof res.body.logId === 'string' ? res.body.logId : undefined,
            providerRef: typeof res.body.providerRef === 'string' ? res.body.providerRef : null,
            providerCode: typeof res.body.providerCode === 'string' ? res.body.providerCode : `HTTP_${res.status}`,
            acceptanceState: 'ACCEPTED',
            idempotentReplay: isReplay,
            attempts: attempt,
          };
          this.processedKeys.set(idempotencyKey, result);
          return result;
        }

        lastCode = `HTTP_${res.status}`;
        lastErrorCode = errorCode;
        lastAcceptanceState =
          acceptanceState ?? (res.status === 503 ? 'UNKNOWN' : res.status >= 400 && res.status < 500 ? 'DEFINITELY_NOT_ACCEPTED' : 'UNKNOWN');
        lastError = String(res.body.error ?? res.body.message ?? 'Provider rejected SMS request');

        // SwalaSMS contract: DEFINITELY_NOT_ACCEPTED (401/403/409/422, spam, DAILY_LIMIT_REACHED, IDEMPOTENCY_CONFLICT) must NOT be retried blindly
        const isDefinitelyRejected =
          lastAcceptanceState === 'DEFINITELY_NOT_ACCEPTED' ||
          (res.status >= 400 && res.status < 500 && res.status !== 429);

        if (isDefinitelyRejected) {
          return {
            ok: false,
            status: 'failed',
            providerCode: lastCode,
            errorCode: lastErrorCode,
            acceptanceState: 'DEFINITELY_NOT_ACCEPTED',
            error: lastError,
            attempts: attempt,
          };
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Network error calling MacTech SMS Edge Function';
        lastCode = 'NETWORK_ERROR';
        lastAcceptanceState = 'UNKNOWN';
      }

      if (attempt < maxRetries) {
        await sleep(calculateBackoffMs(attempt, baseBackoffMs));
      }
    }

    return {
      ok: false,
      status: 'failed',
      providerCode: lastCode,
      errorCode: lastErrorCode,
      acceptanceState: lastAcceptanceState,
      error: lastError,
      attempts: maxRetries,
    };
  }
}

const supabaseEdgeTransport: SmsTransport = async (payload) => {
  const { data, error } = await supabase.functions.invoke('mactech-sms', {
    body: { action: 'send', ...payload },
  });

  if (error) {
    return {
      status: 503,
      body: { error: error.message, acceptance_state: 'UNKNOWN' },
    };
  }

  return {
    status: 202,
    body: (data as Record<string, unknown>) ?? {},
  };
};

export const mactechSms = new MacTechSmsDispatcher(supabaseEdgeTransport);

export async function sendBulkSmsViaSwala(payload: BulkSmsDispatchPayload) {
  const idempotencyKey = payload.idempotencyKey ?? createIdempotencyKey(`bulk-${payload.category}`);
  const { data, error } = await supabase.functions.invoke('mactech-sms', {
    body: {
      action: 'send_bulk',
      ...payload,
      message: normalizeGsm7Text(payload.message),
      idempotencyKey,
    },
  });
  if (error) throw new Error(error.message);
  return data as Record<string, unknown>;
}

export async function fetchSwalaBalance(): Promise<SwalaBalanceResponse> {
  const { data, error } = await supabase.functions.invoke('mactech-sms', {
    body: { action: 'balance' },
  });
  if (error) throw new Error(error.message);
  return data as SwalaBalanceResponse;
}

export async function fetchSwalaSenderIds(): Promise<{ success: boolean; data: SwalaSenderIdItem[] }> {
  const { data, error } = await supabase.functions.invoke('mactech-sms', {
    body: { action: 'sender_ids' },
  });
  if (error) throw new Error(error.message);
  return data as { success: boolean; data: SwalaSenderIdItem[] };
}

export async function syncSwalaMessageStatus(logId: string, providerMessageRef: string) {
  const { data, error } = await supabase.functions.invoke('mactech-sms', {
    body: { action: 'check_status', logId, providerMessageRef },
  });
  if (error) throw new Error(error.message);
  return data as Record<string, unknown>;
}

async function extractEdgeFunctionError(error: unknown, fallback: string): Promise<string> {
  if (error && typeof error === 'object') {
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const parsed = (await ctx.json()) as { error?: string; message?: string };
        if (parsed?.error) return parsed.error;
        if (parsed?.message) return parsed.message;
      } catch {
        // Ignore non-JSON body
      }
    }
    if ('message' in error && typeof (error as { message?: unknown }).message === 'string') {
      return (error as { message: string }).message;
    }
  }
  return fallback;
}

export async function requestServerOtp(params: {
  channel: 'sms' | 'email';
  destination: string;
  purpose: 'registration' | 'login' | 'phone_verification' | 'password_reset' | 'mfa';
  language?: LanguageCode;
}) {
  const { data, error } = await supabase.functions.invoke('auth-otp', {
    body: { action: 'request', ...params },
  });
  if (error) {
    throw new Error(await extractEdgeFunctionError(error, 'Failed to send verification code.'));
  }
  const payload = data as { sent?: boolean; destinationMasked?: string; expiresInMinutes?: number; error?: string } | null;
  if (payload?.error) throw new Error(payload.error);
  return payload as { sent: boolean; destinationMasked: string; expiresInMinutes: number };
}

export async function verifyServerOtp(params: {
  channel: 'sms' | 'email';
  destination: string;
  purpose: 'registration' | 'login' | 'phone_verification' | 'password_reset' | 'mfa';
  code: string;
}) {
  const { data, error } = await supabase.functions.invoke('auth-otp', {
    body: { action: 'verify', ...params },
  });
  if (error) {
    throw new Error(await extractEdgeFunctionError(error, 'OTP verification failed.'));
  }
  return data as { verified: boolean; error?: string };
}

export async function resetPasswordWithServerOtp(params: {
  channel: 'sms' | 'email';
  destination: string;
  code: string;
  newPassword: string;
}) {
  const { data, error } = await supabase.functions.invoke('auth-otp', {
    body: { action: 'reset_password', purpose: 'password_reset', ...params },
  });
  if (error) {
    throw new Error(await extractEdgeFunctionError(error, 'Unable to reset password.'));
  }
  const payload = data as { verified?: boolean; reset?: boolean; error?: string } | null;
  if (payload?.error) throw new Error(payload.error);
  return payload as { verified: boolean; reset: boolean };
}
