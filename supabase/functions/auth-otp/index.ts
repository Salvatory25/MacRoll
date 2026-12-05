// ============================================================================
// MacRoll Supabase Edge Function: Server-Side OTP Verification & Password Reset
// - Generates cryptographically secure 6-digit OTP server-side
// - Stores ONLY SHA-256 hash in public.otp_verifications
// - Enforces expiration, single-use, attempt limits, and resend cooldown
// - Dispatches via central MacTech SMS Edge Function (never returns OTP to client)
// - Supports secure password reset after verifying the single-use OTP
// ============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const OTP_TTL_MINUTES = 5;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_ATTEMPTS = 5;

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

function normalizePhone(input: string): string {
  const cleaned = input.trim().replace(/[\s\-()]/g, '');
  if (/^0[67]\d{8}$/.test(cleaned)) {
    return `+255${cleaned.slice(1)}`;
  }
  if (/^255[67]\d{8}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  return cleaned;
}

function generateSecureOtp(): string {
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  const code = (array[0]! % 900000) + 100000;
  return String(code);
}

async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function maskDestination(destination: string): string {
  if (destination.includes('@')) {
    const [local, domain] = destination.split('@');
    return `${(local ?? '').slice(0, 2)}***@${domain ?? ''}`;
  }
  return `${destination.slice(0, 4)}****${destination.slice(-3)}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const payload = (await req.json()) as {
      action: 'request' | 'verify' | 'reset_password';
      channel: 'sms' | 'email';
      destination: string;
      purpose: 'registration' | 'login' | 'phone_verification' | 'password_reset' | 'mfa';
      code?: string;
      newPassword?: string;
      language?: 'en' | 'sw';
    };

    const rawDest = (payload.destination ?? '').trim();
    if (!rawDest) {
      return jsonResponse({ error: 'Enter a valid phone number or email address.' }, 400);
    }

    const normalizedDest = payload.channel === 'sms' ? normalizePhone(rawDest) : rawDest.toLowerCase();
    if (payload.channel === 'sms' && !/^\+?\d{9,15}$/.test(normalizedDest)) {
      return jsonResponse({ error: 'Enter a valid phone number (e.g. +255712345678 or 0712345678).' }, 400);
    }

    const destHash = await sha256Hex(normalizedDest.toLowerCase());

    if (payload.action === 'request') {
      // Rate-limit / resend cooldown check
      const { data: recent } = await adminClient
        .from('otp_verifications')
        .select('id, created_at')
        .eq('destination_hash', destHash)
        .eq('purpose', payload.purpose)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (recent) {
        const elapsedSec = (Date.now() - new Date(recent.created_at).getTime()) / 1000;
        if (elapsedSec < RESEND_COOLDOWN_SECONDS) {
          return jsonResponse(
            {
              error: `Please wait ${Math.ceil(RESEND_COOLDOWN_SECONDS - elapsedSec)} seconds before requesting another code.`,
            },
            429,
          );
        }
      }

      const otp = generateSecureOtp();
      const codeHash = await sha256Hex(`${destHash}:${payload.purpose}:${otp}`);
      const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60_000).toISOString();

      const { data: insertedOtp, error: insertError } = await adminClient
        .from('otp_verifications')
        .insert({
          channel: payload.channel,
          destination_hash: destHash,
          destination_masked: maskDestination(normalizedDest),
          purpose: payload.purpose,
          code_hash: codeHash,
          max_attempts: MAX_ATTEMPTS,
          expires_at: expiresAt,
        })
        .select('id')
        .single();

      if (insertError) throw insertError;

      // Forward to central MacTech SMS gateway for SMS OTPs and check response!
      if (payload.channel === 'sms') {
        const lang = payload.language ?? 'en';
        const message =
          lang === 'sw'
            ? `MacRoll: Namba yako ya uthibitisho ni ${otp}. Itaisha baada ya dakika ${OTP_TTL_MINUTES}. Usishiriki namba hii.`
            : `MacRoll: Your verification code is ${otp}. It expires in ${OTP_TTL_MINUTES} minutes. Never share this code.`;

        const smsRes = await fetch(`${supabaseUrl}/functions/v1/mactech-sms`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${serviceRoleKey}`,
          },
          body: JSON.stringify({
            action: 'send',
            recipient: normalizedDest,
            category: 'otp',
            language: lang,
            message,
            idempotencyKey: `otp-${destHash.slice(0, 12)}-${Date.now()}`,
            isSecurityCritical: true,
          }),
        });

        if (!smsRes.ok) {
          // Clean up un-delivered OTP so user isn't locked by resend cooldown
          if (insertedOtp?.id) {
            await adminClient.from('otp_verifications').delete().eq('id', insertedOtp.id);
          }
          let smsError = 'Unable to send SMS verification code right now.';
          try {
            const errBody = (await smsRes.json()) as { error?: string; message?: string };
            if (errBody?.error) smsError = errBody.error;
            else if (errBody?.message) smsError = errBody.message;
          } catch {
            // Keep default message
          }
          return jsonResponse({ error: smsError }, smsRes.status >= 400 ? smsRes.status : 502);
        }
      }

      return jsonResponse({
        sent: true,
        destinationMasked: maskDestination(normalizedDest),
        expiresInMinutes: OTP_TTL_MINUTES,
      });
    }

    if (payload.action === 'verify' || payload.action === 'reset_password') {
      if (!payload.code || !/^\d{6}$/.test(payload.code.trim())) {
        return jsonResponse({ verified: false, error: 'Enter the 6-digit verification code sent to your phone.' }, 400);
      }

      if (payload.action === 'reset_password') {
        if (!payload.newPassword || payload.newPassword.length < 8) {
          return jsonResponse({ verified: false, error: 'New password must be at least 8 characters.' }, 400);
        }
      }

      const { data: record } = await adminClient
        .from('otp_verifications')
        .select('*')
        .eq('destination_hash', destHash)
        .eq('purpose', payload.purpose)
        .is('consumed_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!record) {
        return jsonResponse({ verified: false, error: 'No active verification code found. Request a new OTP first.' }, 400);
      }

      if (new Date(record.expires_at).getTime() < Date.now()) {
        return jsonResponse({ verified: false, error: 'Verification code has expired. Please request a new one.' }, 400);
      }

      if (record.attempts >= record.max_attempts) {
        return jsonResponse({ verified: false, error: 'Maximum verification attempts exceeded. Request a new code.' }, 429);
      }

      const expectedHash = await sha256Hex(`${destHash}:${payload.purpose}:${payload.code.trim()}`);
      if (expectedHash !== record.code_hash) {
        await adminClient
          .from('otp_verifications')
          .update({ attempts: record.attempts + 1 })
          .eq('id', record.id);

        return jsonResponse({ verified: false, error: 'Incorrect verification code. Please check and try again.' }, 400);
      }

      // Mark single-use OTP consumed
      await adminClient
        .from('otp_verifications')
        .update({ consumed_at: new Date().toISOString() })
        .eq('id', record.id);

      if (payload.action === 'reset_password') {
        const altLocal = normalizedDest.startsWith('+255') ? `0${normalizedDest.slice(4)}` : normalizedDest;
        const { data: matchedProfile } = await adminClient
          .from('profiles')
          .select('id')
          .or(`phone_number.eq.${normalizedDest},phone_number.eq.${altLocal},phone_number.eq.${normalizedDest.replace(/^\+/, '')}`)
          .limit(1)
          .maybeSingle();

        if (!matchedProfile?.id) {
          return jsonResponse(
            {
              verified: true,
              reset: false,
              error: 'OTP verified, but no MacRoll user account is linked to that phone number. Try Email Recovery instead.',
            },
            404,
          );
        }

        const { error: updateErr } = await adminClient.auth.admin.updateUserById(matchedProfile.id as string, {
          password: payload.newPassword!,
        });
        if (updateErr) {
          return jsonResponse({ verified: true, reset: false, error: updateErr.message }, 500);
        }

        return jsonResponse({ verified: true, reset: true });
      }

      return jsonResponse({ verified: true });
    }

    return jsonResponse({ error: 'Unsupported action' }, 400);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'OTP service error' }, 500);
  }
});
