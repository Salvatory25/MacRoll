import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Globe, KeyRound, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { requestServerOtp, resetPasswordWithServerOtp } from '@/lib/sms/mactechSmsService';
import { loginSchema, registerUserSchema } from '@/lib/validation/schemas';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { useAuthTenant } from './AuthTenantProvider';
import { AlertBanner, Button, Card } from '@/components/ui/primitives';
import type { z } from 'zod';

type LoginValues = z.infer<typeof loginSchema>;
type RegisterValues = z.infer<typeof registerUserSchema>;

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const { configured } = useAuthTenant();
  const { language, toggleLanguage, t } = useI18n();
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12 overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[720px] -translate-x-1/2 rounded-full bg-brand/15 blur-3xl"
      />
      <div className="absolute right-4 top-4 z-10">
        <Button variant="secondary" size="sm" onClick={toggleLanguage}>
          <Globe className="h-3.5 w-3.5" />
          <span>{language === 'sw' ? 'SW → EN' : 'EN → SW'}</span>
        </Button>
      </div>
      <Link to="/" className="relative z-10 mb-6 flex items-center gap-2.5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand font-display text-base font-extrabold text-white shadow-glow">
          M
        </div>
        <div>
          <p className="font-display text-lg font-bold text-navy leading-none">MacRoll</p>
          <p className="text-[11px] text-mutedInk">{t('brand.tagline')}</p>
        </div>
      </Link>

      <Card className="relative z-10 w-full max-w-md rounded-3xl p-6 sm:p-8 shadow-elevated">
        <h1 className="font-display text-xl font-extrabold text-navy">{title}</h1>
        <p className="mt-1 text-sm text-mutedInk">{subtitle}</p>

        {!configured && (
          <AlertBanner
            tone="warning"
            title="Supabase Environment Not Configured"
            message="Copy .env.example to .env and configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable live authentication and database persistence."
            className="mt-4"
          />
        )}

        <div className="mt-6">{children}</div>
      </Card>
    </div>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const { hydrateSession } = useAuthTenant();
  const { t } = useI18n();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values: LoginValues) => {
    setServerError(null);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password,
    });
    if (error) {
      setServerError(error.message);
      return;
    }
    await hydrateSession(data.session);
    navigate('/auth/redirect', { replace: true });
  };

  return (
    <AuthShell title={t('auth.loginTitle')} subtitle={t('auth.loginSubtitle')}>
      {serverError && <AlertBanner tone="error" message={serverError} className="mb-4" />}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label className="macroll-label">{t('auth.email')}</label>
          <input type="email" className="macroll-input" placeholder="admin@company.co.tz" {...register('email')} />
          {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label className="macroll-label">{t('auth.password')}</label>
            <Link to="/forgot-password" className="text-xs font-semibold text-brand hover:underline">
              {t('auth.forgotPassword')}
            </Link>
          </div>
          <input type="password" className="macroll-input" placeholder="••••••••" {...register('password')} />
          {errors.password && <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>}
        </div>

        <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
          {t('auth.signIn')}
        </Button>
      </form>

      <p className="mt-6 text-center text-xs text-mutedInk">
        {t('auth.newOrg')}{' '}
        <Link to="/register" className="font-semibold text-brand hover:underline">
          {t('auth.createCompanyAccount')}
        </Link>
      </p>
    </AuthShell>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const { hydrateSession } = useAuthTenant();
  const { t } = useI18n();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({ resolver: zodResolver(registerUserSchema) });

  const onSubmit = async (values: RegisterValues) => {
    setServerError(null);
    const { data: regData, error: regError } = await supabase.functions.invoke('register-account', {
      body: {
        fullName: values.fullName,
        email: values.email,
        phoneNumber: values.phoneNumber,
        password: values.password,
      },
    });

    if (regError || (regData && typeof regData === 'object' && 'error' in regData && regData.error)) {
      const msg =
        (regData && typeof regData === 'object' && 'error' in regData && typeof regData.error === 'string'
          ? regData.error
          : null) ??
        regError?.message ??
        'Unable to create account.';
      setServerError(msg);
      return;
    }

    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password,
    });
    if (signInError) {
      setServerError(signInError.message);
      return;
    }
    await hydrateSession(signInData.session);
    navigate('/onboarding', { replace: true });
  };

  return (
    <AuthShell title={t('auth.registerTitle')} subtitle={t('auth.registerSubtitle')}>
      {serverError && <AlertBanner tone="error" message={serverError} className="mb-4" />}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label className="macroll-label">{t('auth.fullName')}</label>
          <input className="macroll-input" placeholder="Amina Juma" {...register('fullName')} />
          {errors.fullName && <p className="mt-1 text-xs text-rose-600">{errors.fullName.message}</p>}
        </div>

        <div>
          <label className="macroll-label">{t('auth.businessEmail')}</label>
          <input type="email" className="macroll-input" placeholder="amina@company.co.tz" {...register('email')} />
          {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
        </div>

        <div>
          <label className="macroll-label">{t('auth.phone')} (Tanzania / E.164)</label>
          <input className="macroll-input" placeholder="+255712345678" {...register('phoneNumber')} />
          {errors.phoneNumber && <p className="mt-1 text-xs text-rose-600">{errors.phoneNumber.message}</p>}
        </div>

        <div>
          <label className="macroll-label">{t('auth.password')}</label>
          <input type="password" className="macroll-input" placeholder="Min 8 chars, 1 uppercase, 1 number" {...register('password')} />
          {errors.password && <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>}
        </div>

        <div>
          <label className="macroll-label">{t('auth.confirmPassword')}</label>
          <input type="password" className="macroll-input" placeholder="Repeat password" {...register('confirmPassword')} />
          {errors.confirmPassword && <p className="mt-1 text-xs text-rose-600">{errors.confirmPassword.message}</p>}
        </div>

        <Button type="submit" variant="accent" className="w-full" loading={isSubmitting}>
          {t('auth.continueSetup')}
        </Button>
      </form>

      <p className="mt-6 text-center text-xs text-mutedInk">
        {t('auth.alreadyRegistered')}{' '}
        <Link to="/login" className="font-semibold text-brand hover:underline">
          {t('auth.signIn')}
        </Link>
      </p>
    </AuthShell>
  );
}

export function PasswordRecoveryPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'email' | 'sms_otp'>('email');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const handleEmailReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });
    setBusy(false);
    if (error) setStatusMsg({ tone: 'error', text: error.message });
    else setStatusMsg({ tone: 'success', text: 'If the email exists, a password recovery link has been sent.' });
  };

  const handleRequestOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!phone.trim()) {
      setStatusMsg({ tone: 'error', text: 'Enter your registered phone number first (e.g. +255712345678).' });
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await requestServerOtp({ channel: 'sms', destination: phone.trim(), purpose: 'password_reset' });
      setOtpSent(true);
      setStatusMsg({
        tone: 'success',
        text: `OTP sent via MacTech SMS to ${res.destinationMasked}. Expires in ${res.expiresInMinutes} min.`,
      });
    } catch (err) {
      setStatusMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to send OTP' });
    } finally {
      setBusy(false);
    }
  };

  const handleResetWithOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setStatusMsg({ tone: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await resetPasswordWithServerOtp({
        channel: 'sms',
        destination: phone.trim(),
        code: otpCode.trim(),
        newPassword,
      });
      if (res.reset) {
        setStatusMsg({
          tone: 'success',
          text: 'Password updated successfully! Redirecting you to Sign In...',
        });
        setTimeout(() => navigate('/login'), 1500);
      }
    } catch (err) {
      setStatusMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to reset password' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Account Recovery" subtitle="Reset your password via Email or server-verified MacTech SMS OTP.">
      <div className="mb-4 grid grid-cols-2 gap-2 rounded-full bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => {
            setMode('email');
            setStatusMsg(null);
          }}
          className={`rounded-full py-1.5 text-xs font-semibold transition ${mode === 'email' ? 'bg-white text-navy shadow-sm' : 'text-mutedInk'}`}
        >
          Email Recovery
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('sms_otp');
            setStatusMsg(null);
          }}
          className={`rounded-full py-1.5 text-xs font-semibold transition ${mode === 'sms_otp' ? 'bg-white text-navy shadow-sm' : 'text-mutedInk'}`}
        >
          MacTech SMS OTP
        </button>
      </div>

      {statusMsg && <AlertBanner tone={statusMsg.tone} message={statusMsg.text} className="mb-4" />}

      {mode === 'email' ? (
        <form onSubmit={handleEmailReset} className="space-y-4">
          <div>
            <label className="macroll-label">Registered Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="macroll-input"
              placeholder="you@company.co.tz"
            />
          </div>
          <Button type="submit" className="w-full" loading={busy}>
            <KeyRound className="h-4 w-4" />
            Send Recovery Link
          </Button>
        </form>
      ) : (
        <form onSubmit={otpSent ? handleResetWithOtp : handleRequestOtp} className="space-y-4">
          <div>
            <label className="macroll-label">Registered Phone Number</label>
            <div className="flex gap-2">
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="macroll-input"
                placeholder="+255712345678 or 0712345678"
                required
              />
              <Button type="button" variant="outline" onClick={() => void handleRequestOtp()} loading={busy}>
                {otpSent ? 'Resend' : 'Send OTP'}
              </Button>
            </div>
          </div>

          {otpSent && (
            <>
              <div>
                <label className="macroll-label">6-Digit Verification Code</label>
                <input
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  maxLength={6}
                  className="macroll-input font-mono tracking-widest"
                  placeholder="000000"
                  required
                />
              </div>

              <div>
                <label className="macroll-label">New Password</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  minLength={8}
                  className="macroll-input"
                  placeholder="At least 8 characters"
                  required
                />
              </div>

              <Button type="submit" variant="accent" className="w-full" loading={busy}>
                <ShieldCheck className="h-4 w-4" />
                Verify OTP &amp; Reset Password
              </Button>
            </>
          )}
        </form>
      )}

      <p className="mt-6 text-center text-xs text-mutedInk">
        <Link to="/login" className="font-semibold text-brand hover:underline">
          Back to Sign In
        </Link>
      </p>
    </AuthShell>
  );
}
