import React from "react";
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, X } from "lucide-react";
import type { UnifiedRiskLevel } from "../../types/guardian";

export interface GuardianCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "elevated" | "subtle" | "forest";
  padding?: "sm" | "md" | "lg";
}

export const GuardianCard: React.FC<GuardianCardProps> = ({
  variant = "default",
  padding = "md",
  className = "",
  children,
  ...rest
}) => {
  const padMap = {
    sm: "p-3.5",
    md: "p-5",
    lg: "p-6 sm:p-7",
  };
  const variantMap = {
    default: "gp-card rounded-2xl",
    elevated: "gm-glass-card rounded-2xl",
    subtle: "gm-glass-sub rounded-xl",
    forest:
      "gm-forest-surface rounded-2xl bg-[#0F3428] text-[#F4F0E6] border border-[#C6A15B]/40 shadow-lg",
  };

  return (
    <div className={`${variantMap[variant]} ${padMap[padding]} ${className}`} {...rest}>
      {children}
    </div>
  );
};

export interface GuardianButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "emerald" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
}

export const GuardianButton: React.FC<GuardianButtonProps> = ({
  variant = "primary",
  size = "md",
  className = "",
  children,
  type = "button",
  ...rest
}) => {
  const sizeMap = {
    sm: "min-h-[38px] px-3.5 py-1.5 text-xs rounded-xl",
    md: "min-h-[44px] px-4.5 py-2.5 text-sm rounded-xl",
    lg: "min-h-[52px] px-6 py-3.5 text-base rounded-2xl",
  };
  const variantMap = {
    primary: "gm-gold-btn font-semibold",
    secondary:
      "border border-[var(--gm-border)] bg-[var(--gm-surface)] text-[var(--gm-ivory)] hover:border-[var(--gm-champagne)] font-medium",
    emerald:
      "bg-[#166B4D] hover:bg-[#1B7A58] text-[#FFFFFF] font-semibold shadow-sm border border-[#43C6A5]/30",
    danger: "gm-emergency-btn font-semibold",
    ghost:
      "bg-transparent hover:bg-[var(--gm-surface-elevated)] text-[var(--gm-ivory)] font-medium",
  };

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${sizeMap[size]} ${variantMap[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

export interface GuardianInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  errorText?: string;
}

export const GuardianInput: React.FC<GuardianInputProps> = ({
  label,
  helperText,
  errorText,
  id,
  className = "",
  ...rest
}) => {
  const inputId = id || React.useId();
  return (
    <div className="space-y-1.5 w-full">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-sm font-semibold text-[var(--gm-ivory)]"
        >
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border bg-[var(--gm-surface)] text-[var(--gm-ivory)] placeholder:text-[var(--gm-silver)]/70 transition-colors ${
          errorText
            ? "border-[var(--gm-coral)] focus:border-[var(--gm-coral)]"
            : "border-[var(--gm-border)] focus:border-[var(--gm-emerald)]"
        } ${className}`}
        {...rest}
      />
      {errorText ? (
        <p className="text-xs font-medium text-[var(--gm-coral)]">{errorText}</p>
      ) : helperText ? (
        <p className="text-xs text-[var(--gm-silver)]">{helperText}</p>
      ) : null}
    </div>
  );
};

export interface GuardianAlertProps {
  tone?: "info" | "success" | "warning" | "danger";
  title?: string;
  children: React.ReactNode;
  className?: string;
}

export const GuardianAlert: React.FC<GuardianAlertProps> = ({
  tone = "info",
  title,
  children,
  className = "",
}) => {
  const styles = {
    info: "border-[#166B4D]/35 bg-[#166B4D]/10 text-[var(--gm-ivory)]",
    success: "border-[#43C6A5]/45 bg-[#43C6A5]/12 text-[var(--gm-ivory)]",
    warning: "border-[#C6A15B]/50 bg-[#C6A15B]/14 text-[var(--gm-ivory)]",
    danger: "border-[#E87575]/50 bg-[#E87575]/12 text-[var(--gm-ivory)]",
  };
  const Icon =
    tone === "success"
      ? CheckCircle2
      : tone === "warning"
        ? AlertTriangle
        : tone === "danger"
          ? ShieldAlert
          : Info;

  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={`rounded-xl border p-4 flex items-start gap-3 ${styles[tone]} ${className}`}
    >
      <Icon className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="space-y-1 text-sm leading-relaxed min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
};

export interface GuardianModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export const GuardianModal: React.FC<GuardianModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = "max-w-xl",
}) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className={`w-full ${maxWidthClass} gm-glass-card rounded-2xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto`}>
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--gm-border)]">
          <div>
            <h2 className="text-lg font-bold text-[var(--gm-ivory)]">{title}</h2>
            {subtitle && <p className="text-xs text-[var(--gm-silver)] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center border border-[var(--gm-border)] text-[var(--gm-silver)] hover:text-[var(--gm-ivory)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="pt-4">{children}</div>
      </div>
    </div>
  );
};

export const GuardianSkeleton: React.FC<{ lines?: number; className?: string }> = ({
  lines = 3,
  className = "",
}) => (
  <div className={`space-y-2.5 ${className}`} aria-busy="true" aria-label="Loading content">
    {Array.from({ length: lines }).map((_, idx) => (
      <div
        key={idx}
        className={`h-4 rounded-lg gm-skeleton ${idx === lines - 1 ? "w-2/3" : "w-full"}`}
      />
    ))}
  </div>
);

export const RiskBadge: React.FC<{ level: UnifiedRiskLevel; score?: number }> = ({
  level,
  score,
}) => {
  const styles: Record<UnifiedRiskLevel, string> = {
    LOW: "bg-[#166B4D]/15 text-[#156649] dark:text-[#43C6A5] border-[#43C6A5]/40",
    MODERATE: "bg-[#C6A15B]/20 text-[#8E6319] dark:text-[#E6C98A] border-[#C6A15B]/45",
    HIGH: "bg-[#D9535F]/18 text-[#B8323E] dark:text-[#E87575] border-[#E87575]/50",
  };
  const labels: Record<UnifiedRiskLevel, string> = {
    LOW: "LOW RISK",
    MODERATE: "CAUTION",
    HIGH: "HIGH RISK",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border tabular-nums ${styles[level]}`}
    >
      <span>{labels[level]}</span>
      {typeof score === "number" && <span>· {score}/100</span>}
    </span>
  );
};
