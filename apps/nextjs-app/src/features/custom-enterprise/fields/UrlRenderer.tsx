import React from 'react';

export interface UrlRendererProps {
  value: unknown;
  className?: string;
}

export function isValidUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

export const UrlRenderer: React.FC<UrlRendererProps> = React.memo(
  ({ value, className = '' }) => {
    const strVal = value != null ? String(value).trim() : '';
    if (!strVal) return null;

    const valid = isValidUrl(strVal);
    const startsWithWww = strVal.startsWith('www.');

    // If invalid and does not start with www., render as safe plain text with warning style (blocks javascript: XSS)
    if (!valid && !startsWithWww) {
      return (
        <span
          className={`inline-flex items-center text-sm text-amber-600 dark:text-amber-400 line-through ${className}`}
          title={`Invalid URL: ${strVal}`}
        >
          <span className="truncate max-w-[240px]">{strVal}</span>
        </span>
      );
    }

    const href = valid ? strVal : `https://${strVal}`;

    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-1 text-sm text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-offset-2 rounded-sm ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="truncate max-w-[240px]" title={strVal}>
          {strVal}
        </span>
        <span className="text-[10px] text-muted-foreground" aria-hidden="true">↗</span>
      </a>
    );
  }
);
