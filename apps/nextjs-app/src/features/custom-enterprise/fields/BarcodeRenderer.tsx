import React from 'react';
import Barcode from 'react-barcode';

export interface BarcodeRendererProps {
  value: unknown;
  height?: number;
  width?: number;
  fontSize?: number;
  className?: string;
  format?: 'CODE128' | 'EAN13' | 'UPC';
  showText?: boolean;
}

export function isValidBarcodeValue(
  value: string,
  format: 'CODE128' | 'EAN13' | 'UPC' = 'CODE128'
): boolean {
  if (!value) return false;
  switch (format) {
    case 'EAN13':
      return /^\d{12,13}$/.test(value);
    case 'UPC':
      return /^\d{11,12}$/.test(value);
    case 'CODE128':
    default:
      // CODE128 supports ASCII 0-127
      return /^[\x00-\x7F]+$/.test(value);
  }
}

export const BarcodeRenderer: React.FC<BarcodeRendererProps> = React.memo(
  ({
    value,
    height = 36,
    width = 1.3,
    fontSize = 11,
    className = '',
    format = 'CODE128',
    showText = false,
  }) => {
    const strVal = value != null ? String(value).trim() : '';

    if (!strVal) {
      return <span className="text-xs text-muted-foreground italic">Empty</span>;
    }

    if (!isValidBarcodeValue(strVal, format)) {
      return (
        <span className="font-mono text-xs text-foreground bg-muted px-1.5 py-0.5 rounded border border-border">
          {strVal}
        </span>
      );
    }

    try {
      return (
        <div
          className={`inline-block p-1 bg-white rounded border border-border shadow-sm [content-visibility:auto] [contain-intrinsic-size:160px_40px] ${className}`}
        >
          <Barcode
            value={strVal}
            height={height}
            width={width}
            fontSize={fontSize}
            margin={2}
            format={format}
            lineColor="#1e293b"
          />
          {showText && (
            <span
              className="text-[10px] text-slate-700 dark:text-slate-800 font-mono truncate max-w-[160px] block text-center"
              title={strVal}
            >
              {strVal}
            </span>
          )}
        </div>
      );
    } catch {
      return (
        <span className="font-mono text-xs text-foreground bg-muted px-1.5 py-0.5 rounded border border-border">
          {strVal}
        </span>
      );
    }
  }
);
