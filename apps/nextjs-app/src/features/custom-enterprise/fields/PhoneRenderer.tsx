import React from 'react';

export interface PhoneRendererProps {
  value: unknown;
  className?: string;
}

export function isValidPhone(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  const formattedPhoneRegex = /^\+?[0-9\s\-().]{7,25}$/;
  const digitsOnly = trimmed.replace(/\D/g, '');
  return formattedPhoneRegex.test(trimmed) && digitsOnly.length >= 7 && digitsOnly.length <= 15;
}

export const PhoneRenderer: React.FC<PhoneRendererProps> = React.memo(
  ({ value, className = '' }) => {
    const strVal = value != null ? String(value).trim() : '';
    if (!strVal) return null;

    const valid = isValidPhone(strVal);
    const digitsOnly = strVal.replace(/[^\d+]/g, '');

    return (
      <a
        href={`tel:${digitsOnly}`}
        className={`inline-flex items-center gap-1 text-sm text-foreground hover:text-primary hover:underline font-mono focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-offset-2 rounded-sm ${
          !valid ? 'text-amber-600 dark:text-amber-400 line-through' : ''
        } ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        <span title={strVal}>{strVal}</span>
      </a>
    );
  }
);
