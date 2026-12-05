import React from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-navy text-white hover:bg-navy-600 focus:ring-navy/25 shadow-sm',
  accent: 'bg-brand text-white hover:bg-brand-600 focus:ring-brand/25 shadow-sm',
  secondary: 'bg-brand-50 text-brand-700 hover:bg-brand-100 focus:ring-brand/20',
  outline: 'border border-slate-200 bg-white text-ink hover:bg-slate-50 focus:ring-brand/20',
  ghost: 'text-mutedInk hover:bg-brand-50/70 hover:text-navy',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 focus:ring-rose-500/25',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3.5 text-xs gap-1.5',
  md: 'h-9 px-4 text-sm gap-2',
  lg: 'h-11 px-6 text-sm gap-2',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', loading, disabled, children, ...props }, ref) => (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center rounded-full font-medium transition-all focus:outline-none focus:ring-2 disabled:opacity-55 disabled:cursor-not-allowed',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  ),
);
Button.displayName = 'Button';

type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'navy';

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-rose-50 text-rose-700 border-rose-200',
  info: 'bg-brand-50 text-brand-700 border-brand-200',
  navy: 'bg-brand-50 text-brand-700 border-brand-200',
};

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize',
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function statusToBadgeTone(status: string): BadgeTone {
  switch (status.toLowerCase()) {
    case 'active':
    case 'approved':
    case 'paid':
    case 'delivered':
    case 'settled':
    case 'completed':
    case 'present':
      return 'success';
    case 'pending':
    case 'pending_approval':
    case 'trialing':
    case 'processing':
    case 'calculating':
    case 'submitted':
    case 'late':
      return 'warning';
    case 'rejected':
    case 'failed':
    case 'suspended':
    case 'terminated':
    case 'reversed':
    case 'overdue':
    case 'absent':
      return 'danger';
    case 'draft':
    case 'open':
    case 'on_leave':
      return 'info';
    default:
      return 'neutral';
  }
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn('macroll-card p-5', className)}>{children}</div>;
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-navy sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-mutedInk">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  subtext,
  icon,
  iconTone = 'brand',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
  iconTone?: 'brand' | 'emerald' | 'amber' | 'sky';
}) {
  const iconToneClasses = {
    brand: 'bg-brand text-white shadow-sm',
    emerald: 'bg-emerald-500 text-white shadow-sm',
    amber: 'bg-orange-500 text-white shadow-sm',
    sky: 'bg-sky-500 text-white shadow-sm',
  };

  return (
    <div className="macroll-card p-3.5 sm:p-5 transition-shadow hover:shadow-elevated">
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <div className="min-w-0">
          <p className="text-[11px] sm:text-xs font-medium text-mutedInk truncate">{label}</p>
          <p className="mt-1.5 sm:mt-2 text-lg sm:text-2xl font-bold tracking-tight text-navy truncate">{value}</p>
          {subtext && <p className="mt-1 text-[11px] sm:text-xs text-mutedInk truncate">{subtext}</p>}
        </div>
        {icon && (
          <div className={cn('flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl', iconToneClasses[iconTone])}>
            {icon}
          </div>
        )}
      </div>
    </div>
  );
}

export function AlertBanner({
  tone = 'info',
  title,
  message,
  className,
}: {
  tone?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  message: string;
  className?: string;
}) {
  const styles = {
    info: 'bg-brand-50 border-brand-200 text-navy',
    success: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    warning: 'bg-amber-50 border-amber-200 text-amber-900',
    error: 'bg-rose-50 border-rose-200 text-rose-900',
  };
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'error' || tone === 'warning' ? AlertCircle : Info;

  return (
    <div className={cn('flex items-start gap-3 rounded-xl border p-3.5 text-sm', styles[tone], className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        {title && <p className="font-semibold">{title}</p>}
        <p className={cn(title && 'mt-0.5 text-xs opacity-90')}>{message}</p>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-brand-200 bg-brand-50/30 px-6 py-12 text-center">
      {icon && <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand">{icon}</div>}
      <h3 className="text-sm font-semibold text-navy">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-mutedInk">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 animate-pulse">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="h-12 w-full rounded-xl bg-slate-200/70" />
      ))}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/40 p-4 backdrop-blur-xs">
      <div className={cn('w-full rounded-2xl bg-white shadow-elevated max-h-[90vh] flex flex-col border border-slate-200/80', maxWidth)}>
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-navy">{title}</h2>
            {description && <p className="mt-0.5 text-xs text-mutedInk">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-full p-1.5 text-mutedInk hover:bg-slate-100 hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search...',
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="macroll-input pl-10"
      />
    </div>
  );
}
