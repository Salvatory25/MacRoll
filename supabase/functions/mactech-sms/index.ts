// ============================================================================
// MacRoll Supabase Edge Function: Central MacTech SMS Gateway (SwalaSMS API)
// OpenAPI Spec: SwalaSMS Developer API v1.0.0 (https://swalasms.com/api)
//
// Supported actions:
//   - send         -> POST /v1/sms/messages       (single SMS, returns 202 Accepted)
//   - send_bulk    -> POST /v2/sms/send-bulk      (personalized bulk SMS up to 10,000)
//   - check_status -> GET  /v1/sms/messages/{uid} (reconcile real carrier delivery)
//   - balance      -> GET  /v1/sms/balance        (wallet credits + daily key limit)
//   - sender_ids   -> GET  /v1/sender-ids         (list existing approved sender IDs)
//
// SECURITY RULES:
// - MACTECH_SMS_API_KEY is loaded EXCLUSIVELY from Supabase Edge Function secrets.
// - Never hardcodes credentials, never logs API keys or plaintext OTPs.
// - Reuses existing approved MacTech Sender ID; NEVER creates a new Sender ID.
// - Respects SwalaSMS acceptance_state: DEFINITELY_NOT_ACCEPTED vs UNKNOWN (503).
// - Marks 'submitted' on 202 Accepted; transitions to 'delivered' ONLY when
//   SwalaSMS reports status='delivered' with delivered_at.
// ============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const SWALA_DEFAULT_BASE_URL = 'https://swalasms.com/api';

export type SmsCategory =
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

export interface SwalaSingleSendPayload {
  action?: 'send';
  companyId?: string | null;
  recipient: string;
  category: SmsCategory;
  templateKey?: string;
  language?: 'en' | 'sw';
  message: string;
  idempotencyKey: string;
  isSecurityCritical?: boolean;
  senderId?: string;
}

export interface SwalaBulkSendPayload {
  action: 'send_bulk';
  companyId: string;
  category: SmsCategory;
  campaignName?: string;
  message: string;
  recipients: Array<string | { to: string; [key: string]: string | number }>;
  idempotencyKey: string;
  scheduledAt?: string | null;
  senderId?: string;
}

export interface SwalaStatusCheckPayload {
  action: 'check_status';
  logId: string;
  providerMessageRef: string;
}

export interface SwalaAdminQueryPayload {
  action: 'balance' | 'sender_ids';
}

type EdgeRequestPayload =
  | SwalaSingleSendPayload
  | SwalaBulkSendPayload
  | SwalaStatusCheckPayload
  | SwalaAdminQueryPayload;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function maskPhoneNumber(phone: string): string {
  const cleaned = phone.replace(/\s+/g, '');
  if (cleaned.length <= 6) return '***';
  return `${cleaned.slice(0, 4)}****${cleaned.slice(-3)}`;
}

/**
 * Normalizes punctuation to GSM-7 safe equivalents before sending so MacRoll
 * avoids unnecessary Unicode segment charges on SwalaSMS.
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

async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function swalaFetch(
  path: string,
  options: {
    method?: 'GET' | 'POST';
    apiKey: string;
    baseUrl: string;
    idempotencyKey?: string;
    body?: Record<string, unknown>;
  },
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${options.apiKey}`,
    Accept: 'application/json',
  };
  if (options.body) headers['Content-Type'] = 'application/json';
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

  const response = await fetch(`${options.baseUrl.replace(/\/+$/, '')}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { success: false, message: text.slice(0, 240) };
  }

  return { status: response.status, json };
}

/**
 * Resolves the existing approved MacTech Sender ID without ever creating a new one.
 * Uses MACTECH_SMS_SENDER_ID secret when configured; otherwise fetches the first
 * usable approved sender ID from GET /v1/sender-ids.
 */
async function resolveApprovedSenderId(
  explicitSenderId: string | undefined,
  configuredSenderId: string | undefined,
  apiKey: string,
  baseUrl: string,
): Promise<string> {
  if (explicitSenderId?.trim()) return explicitSenderId.trim();
  if (configuredSenderId?.trim()) return configuredSenderId.trim();

  const { status, json } = await swalaFetch('/v1/sender-ids', { apiKey, baseUrl });
  if (status === 200 && Array.isArray(json.data)) {
    const usable = (json.data as Array<Record<string, unknown>>).find(
      (s) => s.is_usable === true || s.status === 'approved',
    );
    const name = usable?.sender_id ?? usable?.name;
    if (typeof name === 'string' && name.trim()) return name.trim();
  }

  throw new Error(
    'No approved SwalaSMS Sender ID found. Set MACTECH_SMS_SENDER_ID secret to your existing approved MacTech Sender ID.',
  );
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const swalaBaseUrl = Deno.env.get('MACTECH_SMS_API_URL') || SWALA_DEFAULT_BASE_URL;
    const swalaApiKey = Deno.env.get('MACTECH_SMS_API_KEY') ?? '';
    const configuredSenderId = Deno.env.get('MACTECH_SMS_SENDER_ID') ?? '';

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Missing Authorization header' }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const payload = (await req.json()) as EdgeRequestPayload;
    const action = payload.action ?? 'send';

    if (!swalaApiKey) {
      return jsonResponse(
        {
          error: 'MACTECH_SMS_API_KEY secret is not configured in Supabase Edge Function secrets.',
          error_code: 'MISSING_API_KEY',
          acceptance_state: 'DEFINITELY_NOT_ACCEPTED',
        },
        500,
      );
    }

    // ------------------------------------------------------------------------
    // ACTION: BALANCE (GET /v1/sms/balance)
    // ------------------------------------------------------------------------
    if (action === 'balance') {
      const { status, json } = await swalaFetch('/v1/sms/balance', {
        apiKey: swalaApiKey,
        baseUrl: swalaBaseUrl,
      });
      return jsonResponse(json, status);
    }

    // ------------------------------------------------------------------------
    // ACTION: SENDER_IDS (GET /v1/sender-ids) — Read-only; never creates one
    // ------------------------------------------------------------------------
    if (action === 'sender_ids') {
      const { status, json } = await swalaFetch('/v1/sender-ids', {
        apiKey: swalaApiKey,
        baseUrl: swalaBaseUrl,
      });
      return jsonResponse(json, status);
    }

    // ------------------------------------------------------------------------
    // ACTION: CHECK_STATUS (GET /v1/sms/messages/{uid})
    // Reconciles actual carrier delivery status into public.sms_logs
    // ------------------------------------------------------------------------
    if (action === 'check_status') {
      const statusReq = payload as SwalaStatusCheckPayload;
      if (!statusReq.providerMessageRef || !statusReq.logId) {
        return jsonResponse({ error: 'logId and providerMessageRef are required' }, 400);
      }

      const { status, json } = await swalaFetch(
        `/v1/sms/messages/${encodeURIComponent(statusReq.providerMessageRef)}`,
        { apiKey: swalaApiKey, baseUrl: swalaBaseUrl },
      );

      if (status === 200 && json.data && typeof json.data === 'object') {
        const msgData = json.data as Record<string, unknown>;
        const rawStatus = String(msgData.status ?? 'queued').toLowerCase();
        const mappedProcessing =
          rawStatus === 'delivered'
            ? 'delivered'
            : rawStatus === 'failed'
              ? 'failed'
              : rawStatus === 'processing'
                ? 'processing'
                : 'submitted';

        await adminClient
          .from('sms_logs')
          .update({
            processing_status: mappedProcessing,
            delivery_status:
              rawStatus === 'delivered'
                ? 'delivered'
                : rawStatus === 'failed'
                  ? 'failed'
                  : 'submitted',
            delivered_at: typeof msgData.delivered_at === 'string' ? msgData.delivered_at : null,
            failure_reason: typeof msgData.failure_reason === 'string' ? msgData.failure_reason : null,
          })
          .eq('id', statusReq.logId);
      }

      return jsonResponse(json, status);
    }

    // ------------------------------------------------------------------------
    // ACTION: SEND_BULK (POST /v2/sms/send-bulk)
    // Personalized batch SMS (e.g., payroll completion / payslip alerts)
    // ------------------------------------------------------------------------
    if (action === 'send_bulk') {
      const bulk = payload as SwalaBulkSendPayload;
      if (!bulk.companyId || !bulk.message || !bulk.idempotencyKey || !Array.isArray(bulk.recipients) || bulk.recipients.length === 0) {
        return jsonResponse({ error: 'companyId, message, idempotencyKey, and non-empty recipients are required' }, 400);
      }

      const { data: settings } = await adminClient
        .from('company_settings')
        .select('sms_notifications_enabled')
        .eq('company_id', bulk.companyId)
        .maybeSingle();

      if (settings && settings.sms_notifications_enabled === false) {
        return jsonResponse({ skipped: true, reason: 'Company SMS notifications disabled' }, 200);
      }

      const senderId = await resolveApprovedSenderId(bulk.senderId, configuredSenderId, swalaApiKey, swalaBaseUrl);
      const cleanMessage = normalizeGsm7Text(bulk.message);

      const { status, json } = await swalaFetch('/v2/sms/send-bulk', {
        method: 'POST',
        apiKey: swalaApiKey,
        baseUrl: swalaBaseUrl,
        idempotencyKey: bulk.idempotencyKey,
        body: {
          recipients: bulk.recipients,
          message: cleanMessage,
          sender_id: senderId,
          ...(bulk.campaignName ? { campaign_name: bulk.campaignName } : {}),
          ...(bulk.scheduledAt ? { scheduled_at: bulk.scheduledAt } : {}),
        },
      });

      const accepted = status === 202 || (status === 200 && json.success !== false);
      const dataObj = (json.data as Record<string, unknown> | undefined) ?? {};
      const campaignUid = typeof dataObj.uid === 'string' ? dataObj.uid : null;

      // Record summary log entry for bulk dispatch
      await adminClient.from('sms_logs').upsert(
        {
          company_id: bulk.companyId,
          idempotency_key: bulk.idempotencyKey,
          category: bulk.category,
          recipient_hash: await sha256Hex(`bulk:${bulk.idempotencyKey}`),
          recipient_masked: `BULK (${bulk.recipients.length} recipients)`,
          sender_id: senderId,
          language: 'en',
          message_preview: cleanMessage.slice(0, 140),
          is_security_critical: false,
          provider_name: 'swalasms',
          provider_message_ref: campaignUid,
          provider_response_code: `HTTP_${status}`,
          processing_status: accepted ? 'submitted' : 'failed',
          delivery_status: accepted ? 'submitted' : 'failed',
          failure_reason: accepted ? null : String(json.message ?? json.error_code ?? 'Bulk SMS rejected'),
          submitted_at: accepted ? new Date().toISOString() : null,
        },
        { onConflict: 'idempotency_key' },
      );

      return jsonResponse(
        {
          status: accepted ? 'submitted' : 'failed',
          providerRef: campaignUid,
          providerCode: `HTTP_${status}`,
          error_code: json.error_code ?? null,
          acceptance_state: json.acceptance_state ?? (accepted ? 'ACCEPTED' : 'DEFINITELY_NOT_ACCEPTED'),
          data: json.data ?? null,
          error: accepted ? null : String(json.message ?? 'Bulk SMS request failed'),
        },
        accepted ? 202 : status,
      );
    }

    // ------------------------------------------------------------------------
    // ACTION: SEND SINGLE SMS (POST /v1/sms/messages)
    // ------------------------------------------------------------------------
    const single = payload as SwalaSingleSendPayload;
    if (!single.recipient || !single.message || !single.idempotencyKey || !single.category) {
      return jsonResponse({ error: 'recipient, message, category, and idempotencyKey are required' }, 400);
    }

    const isSecurity = Boolean(single.isSecurityCritical || single.category === 'otp' || single.category === 'verification');
    if (!isSecurity && single.companyId) {
      const { data: settings } = await adminClient
        .from('company_settings')
        .select('sms_notifications_enabled')
        .eq('company_id', single.companyId)
        .maybeSingle();

      if (settings && settings.sms_notifications_enabled === false) {
        return jsonResponse({ skipped: true, reason: 'Company SMS notifications disabled' }, 200);
      }
    }

    // Local idempotency check
    const { data: existingLog } = await adminClient
      .from('sms_logs')
      .select('id, processing_status, provider_message_ref')
      .eq('idempotency_key', single.idempotencyKey)
      .maybeSingle();

    if (existingLog && existingLog.processing_status !== 'failed') {
      return jsonResponse({ deduplicated: true, idempotent_replay: true, log: existingLog }, 200);
    }

    const senderId = await resolveApprovedSenderId(single.senderId, configuredSenderId, swalaApiKey, swalaBaseUrl);
    const cleanBody = normalizeGsm7Text(single.message);
    const recipientHash = await sha256Hex(single.recipient.trim());
    const recipientMasked = maskPhoneNumber(single.recipient);
    const safePreview =
      single.category === 'otp' || single.category === 'verification'
        ? '[REDACTED SECURITY OTP]'
        : cleanBody.slice(0, 140);

    const { data: insertedLog, error: insertError } = await adminClient
      .from('sms_logs')
      .upsert(
        {
          company_id: single.companyId ?? null,
          idempotency_key: single.idempotencyKey,
          category: single.category,
          recipient_hash: recipientHash,
          recipient_masked: recipientMasked,
          sender_id: senderId,
          template_key: single.templateKey ?? null,
          language: single.language ?? 'en',
          message_preview: safePreview,
          is_security_critical: isSecurity,
          provider_name: 'swalasms',
          processing_status: 'processing',
        },
        { onConflict: 'idempotency_key' },
      )
      .select('id, retry_count')
      .single();

    if (insertError) throw insertError;

    // Exact SwalaSMS POST /v1/sms/messages request shape
    const { status, json } = await swalaFetch('/v1/sms/messages', {
      method: 'POST',
      apiKey: swalaApiKey,
      baseUrl: swalaBaseUrl,
      idempotencyKey: single.idempotencyKey,
      body: {
        recipient: single.recipient.trim(),
        sender_id: senderId,
        body: cleanBody,
      },
    });

    // SwalaSMS returns 202 Accepted (or 200 on idempotent_replay)
    const accepted = status === 202 || (status === 200 && json.success !== false);
    const dataObj = (json.data as Record<string, unknown> | undefined) ?? {};
    const providerUid =
      typeof dataObj.uid === 'string'
        ? dataObj.uid
        : typeof json.uid === 'string'
          ? json.uid
          : null;
    const acceptanceState = String(
      json.acceptance_state ?? (accepted ? 'ACCEPTED' : status === 503 ? 'UNKNOWN' : 'DEFINITELY_NOT_ACCEPTED'),
    );
    const errorCode = typeof json.error_code === 'string' ? json.error_code : null;
    const failureReason = accepted
      ? null
      : String(json.message ?? errorCode ?? `SwalaSMS returned HTTP ${status}`);

    // Only retry automatically when acceptance_state is UNKNOWN (503) or transient 5xx
    const retryable = !accepted && (acceptanceState === 'UNKNOWN' || status >= 500 || status === 429);

    await adminClient
      .from('sms_logs')
      .update({
        provider_message_ref: providerUid,
        provider_response_code: errorCode ? `HTTP_${status}:${errorCode}` : `HTTP_${status}`,
        processing_status: accepted ? 'submitted' : 'failed',
        delivery_status: accepted ? 'submitted' : 'failed',
        failure_reason: failureReason,
        retry_count: existingLog ? (insertedLog.retry_count ?? 0) + 1 : 0,
        submitted_at: accepted ? new Date().toISOString() : null,
        next_retry_at: retryable ? new Date(Date.now() + 60_000).toISOString() : null,
      })
      .eq('id', insertedLog.id);

    return jsonResponse(
      {
        logId: insertedLog.id,
        status: accepted ? 'submitted' : 'failed',
        providerRef: providerUid,
        providerCode: `HTTP_${status}`,
        error_code: errorCode,
        acceptance_state: acceptanceState,
        idempotent_replay: Boolean(dataObj.idempotent_replay ?? json.idempotent_replay),
        encoding: dataObj.encoding ?? json.encoding ?? null,
        error: failureReason,
      },
      accepted ? 202 : status,
    );
  } catch (err) {
    return jsonResponse(
      {
        error: err instanceof Error ? err.message : 'Unexpected SwalaSMS gateway error',
        acceptance_state: 'UNKNOWN',
      },
      500,
    );
  }
});
