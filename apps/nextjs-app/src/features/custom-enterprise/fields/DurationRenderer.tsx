import React from 'react';

export interface DurationRendererProps {
  value: unknown;
  className?: string;
}

export function formatDuration(seconds: unknown): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = String(Math.floor(total / 3600)).padStart(2, '0');
  const mins = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const secs = String(total % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs}`;
}

export const DurationRenderer: React.FC<DurationRendererProps> = React.memo(
  ({ value, className = '' }) => {
    const formatted = formatDuration(value);
    return (
      <span className={`font-mono text-sm tracking-wide text-foreground ${className}`}>
        {formatted}
      </span>
    );
  }
);
