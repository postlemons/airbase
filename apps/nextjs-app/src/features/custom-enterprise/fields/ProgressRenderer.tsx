import React from 'react';

export interface ProgressRendererProps {
  value: unknown;
  showLabel?: boolean;
  className?: string;
}

export function clampProgress(value: unknown): number {
  const num = Number(value);
  if (isNaN(num)) return 0;
  return Math.min(100, Math.max(0, Math.round(num)));
}

export const ProgressRenderer: React.FC<ProgressRendererProps> = React.memo(
  ({ value, showLabel = true, className = '' }) => {
    const pct = clampProgress(value);

    // Progressive color based on completion percentage
    let barColor = 'bg-primary';
    if (pct >= 100) {
      barColor = 'bg-emerald-500 dark:bg-emerald-400';
    } else if (pct < 30) {
      barColor = 'bg-amber-500';
    }

    return (
      <div className={`flex items-center gap-2.5 w-full min-w-[80px] ${className}`}>
        <div
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Progress"
          className="flex-1 bg-muted rounded-full h-2 overflow-hidden"
        >
          <div
            className={`${barColor} h-full transition-all duration-200 rounded-full`}
            style={{ width: `${pct}%` }}
          />
        </div>
        {showLabel && (
          <span className="text-xs font-medium text-foreground w-9 text-right font-mono">
            {pct}%
          </span>
        )}
      </div>
    );
  }
);
