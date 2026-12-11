import React from 'react';
import { QRCodeSVG } from 'qrcode.react';

export interface QRCodeRendererProps {
  value: unknown;
  size?: number;
  className?: string;
  showText?: boolean;
}

export const QRCodeRenderer: React.FC<QRCodeRendererProps> = React.memo(
  ({ value, size = 80, className = '', showText = false }) => {
    const strVal = value != null ? String(value).trim() : '';

    if (!strVal) {
      return <span className="text-xs text-muted-foreground italic">Empty</span>;
    }

    // Protect low-end devices from massive strings locking up SVG generation
    const safeVal = strVal.length > 2000 ? strVal.slice(0, 2000) : strVal;

    return (
      <div
        className={`inline-flex flex-col items-center gap-1.5 p-1.5 bg-white rounded border border-border shadow-sm [content-visibility:auto] [contain-intrinsic-size:80px_80px] ${className}`}
      >
        <QRCodeSVG value={safeVal} size={size} level="M" includeMargin={false} />
        {showText && (
          <span
            className="text-[10px] text-slate-700 dark:text-slate-800 font-mono truncate max-w-[120px]"
            title={strVal}
          >
            {strVal}
          </span>
        )}
      </div>
    );
  }
);
