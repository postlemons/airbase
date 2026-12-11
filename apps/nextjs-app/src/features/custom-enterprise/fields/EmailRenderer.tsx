import React from 'react';

export interface EmailRendererProps {
  value: unknown;
  className?: string;
}

export function isValidEmail(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const emailRegex =
    /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  return emailRegex.test(value.trim());
}

export const EmailRenderer: React.FC<EmailRendererProps> = React.memo(
  ({ value, className = '' }) => {
    const strVal = value != null ? String(value).trim() : '';
    if (!strVal) return null;

    const valid = isValidEmail(strVal);

    return (
      <a
        href={`mailto:${strVal}`}
        className={`inline-flex items-center gap-1 text-sm text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-offset-2 rounded-sm ${
          !valid ? 'text-amber-600 dark:text-amber-400 line-through' : ''
        } ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="truncate max-w-[220px]" title={strVal}>
          {strVal}
        </span>
      </a>
    );
  }
);
