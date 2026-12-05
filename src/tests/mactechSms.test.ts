import { describe, expect, it, vi } from 'vitest';
import {
  calculateBackoffMs,
  MacTechSmsDispatcher,
  normalizeGsm7Text,
  renderSmsTemplate,
  sanitizeSmsForLog,
  type SmsTransport,
} from '@/lib/sms/mactechSmsService';
import { maskPhoneNumber } from '@/lib/utils';

describe('MacTech SMS Gateway (SwalaSMS Developer API v1/v2) & Privacy Safeguards', () => {
  const noSleep = async () => {};

  it('handles SwalaSMS 202 Accepted as submitted (never prematurely delivered)', async () => {
    const transport = vi.fn<SmsTransport>().mockResolvedValue({
      status: 202,
      body: {
        logId: 'log-1',
        providerRef: 'swala-uid-9988',
        providerCode: 'HTTP_202',
        acceptance_state: 'ACCEPTED',
      },
    });

    const dispatcher = new MacTechSmsDispatcher(transport, { sleep: noSleep });
    const res = await dispatcher.dispatch({
      companyId: 'co-1',
      recipient: '+255712345678',
      category: 'payslip',
      message: 'Your payslip is ready.',
      idempotencyKey: 'payslip-123',
    });

    expect(res.ok).toBe(true);
    expect(res.status).toBe('submitted');
    expect(res.acceptanceState).toBe('ACCEPTED');
    expect(res.providerRef).toBe('swala-uid-9988');
    expect(res.attempts).toBe(1);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('deduplicates repeated dispatches with the same Idempotency-Key', async () => {
    const transport = vi.fn<SmsTransport>().mockResolvedValue({
      status: 202,
      body: { logId: 'log-1', providerRef: 'swala-uid-01' },
    });

    const dispatcher = new MacTechSmsDispatcher(transport, { sleep: noSleep });
    await dispatcher.dispatch({
      recipient: '+255712345678',
      category: 'payroll',
      message: 'Payroll completed.',
      idempotencyKey: 'idem-abc',
    });
    const second = await dispatcher.dispatch({
      recipient: '+255712345678',
      category: 'payroll',
      message: 'Payroll completed.',
      idempotencyKey: 'idem-abc',
    });

    expect(second.status).toBe('deduplicated');
    expect(second.idempotentReplay).toBe(true);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('halts immediately without retry on 401/403 invalid credentials', async () => {
    const transport = vi.fn<SmsTransport>().mockResolvedValue({
      status: 401,
      body: { error: 'Unauthenticated', acceptance_state: 'DEFINITELY_NOT_ACCEPTED' },
    });

    const dispatcher = new MacTechSmsDispatcher(transport, { maxRetries: 3, sleep: noSleep });
    const res = await dispatcher.dispatch({
      recipient: '+255712345678',
      category: 'otp',
      message: 'OTP code 123456',
      isSecurityCritical: true,
    });

    expect(res.ok).toBe(false);
    expect(res.status).toBe('failed');
    expect(res.providerCode).toBe('HTTP_401');
    expect(res.acceptanceState).toBe('DEFINITELY_NOT_ACCEPTED');
    expect(res.attempts).toBe(1);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('halts immediately without retry on 409 IDEMPOTENCY_CONFLICT and 422 DAILY_LIMIT_REACHED', async () => {
    const conflictTransport = vi.fn<SmsTransport>().mockResolvedValue({
      status: 409,
      body: {
        error_code: 'IDEMPOTENCY_CONFLICT',
        acceptance_state: 'DEFINITELY_NOT_ACCEPTED',
        message: 'Idempotency key reused with different body',
      },
    });

    const conflictDispatcher = new MacTechSmsDispatcher(conflictTransport, { maxRetries: 3, sleep: noSleep });
    const conflictRes = await conflictDispatcher.dispatch({
      recipient: '+255712345678',
      category: 'hr',
      message: 'Different message',
      idempotencyKey: 'reused-key',
    });

    expect(conflictRes.ok).toBe(false);
    expect(conflictRes.errorCode).toBe('IDEMPOTENCY_CONFLICT');
    expect(conflictRes.attempts).toBe(1);

    const limitTransport = vi.fn<SmsTransport>().mockResolvedValue({
      status: 422,
      body: {
        error_code: 'DAILY_LIMIT_REACHED',
        acceptance_state: 'DEFINITELY_NOT_ACCEPTED',
        message: 'Daily message limit reached',
      },
    });
    const limitDispatcher = new MacTechSmsDispatcher(limitTransport, { maxRetries: 3, sleep: noSleep });
    const limitRes = await limitDispatcher.dispatch({
      recipient: '+255712345678',
      category: 'payroll',
      message: 'Salary paid',
    });

    expect(limitRes.ok).toBe(false);
    expect(limitRes.errorCode).toBe('DAILY_LIMIT_REACHED');
    expect(limitRes.attempts).toBe(1);
  });

  it('retries SwalaSMS 503 UNKNOWN preserving the EXACT SAME Idempotency-Key with exponential backoff', async () => {
    const sleepSpy = vi.fn(async () => {});
    const seenKeys: string[] = [];
    const transport = vi.fn<SmsTransport>(async (payload) => {
      seenKeys.push(payload.idempotencyKey);
      if (seenKeys.length < 3) {
        return {
          status: 503,
          body: { error: 'Outcome unconfirmed', acceptance_state: 'UNKNOWN' },
        };
      }
      return {
        status: 202,
        body: { logId: 'log-3', providerRef: 'swala-recovered', idempotent_replay: true },
      };
    });

    const dispatcher = new MacTechSmsDispatcher(transport, {
      maxRetries: 3,
      baseBackoffMs: 200,
      sleep: sleepSpy,
    });

    const res = await dispatcher.dispatch({
      recipient: '+255712345678',
      category: 'leave',
      message: 'Leave approved',
      idempotencyKey: 'stable-retry-key',
    });

    expect(res.ok).toBe(true);
    expect(res.attempts).toBe(3);
    expect(seenKeys).toEqual(['stable-retry-key', 'stable-retry-key', 'stable-retry-key']);
    expect(sleepSpy).toHaveBeenNthCalledWith(1, 200);
    expect(sleepSpy).toHaveBeenNthCalledWith(2, 400);
    expect(calculateBackoffMs(3, 200)).toBe(800);
  });

  it('normalizes non-GSM-7 punctuation to protect SMS credit consumption', () => {
    const dirty = '“Habari” — your payslip\u00A0is ready\u200B!';
    expect(normalizeGsm7Text(dirty)).toBe('"Habari" - your payslip is ready!');
  });

  it('redacts OTP plaintext from SMS logs and masks phone numbers', () => {
    expect(sanitizeSmsForLog('otp', 'Your OTP is 987654')).toBe('[REDACTED SECURITY OTP]');
    expect(sanitizeSmsForLog('verification', 'Code: 111222')).toBe('[REDACTED SECURITY OTP]');
    expect(sanitizeSmsForLog('payroll', 'Payroll completed for March')).toBe('Payroll completed for March');
    expect(maskPhoneNumber('+255712345678')).toBe('+255****678');
  });

  it('interpolates bilingual English and Swahili SMS templates safely', () => {
    const sw = renderSmsTemplate('Karibu MacRoll, {{company_name}}! Mfumo wako uko tayari.', {
      company_name: 'Kilimanjaro Ltd',
    });
    expect(sw).toBe('Karibu MacRoll, Kilimanjaro Ltd! Mfumo wako uko tayari.');
  });
});
