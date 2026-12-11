import React from 'react';
import { DurationRenderer } from './DurationRenderer';
import { ProgressRenderer } from './ProgressRenderer';
import { QRCodeRenderer } from './QRCodeRenderer';
import { BarcodeRenderer } from './BarcodeRenderer';
import { EmailRenderer } from './EmailRenderer';
import { UrlRenderer } from './UrlRenderer';
import { PhoneRenderer } from './PhoneRenderer';

export type SpecializedSubtype =
  | 'duration'
  | 'progress'
  | 'qrcode'
  | 'barcode'
  | 'email'
  | 'url'
  | 'phone'
  | string;

export interface SpecializedFieldProps {
  subtype?: SpecializedSubtype;
  value: unknown;
  onChange?: (val: unknown) => void;
  readOnly?: boolean;
  className?: string;
}

export const SpecializedFieldRenderer: React.FC<SpecializedFieldProps> = React.memo(
  ({ subtype, value, readOnly = false, className = '' }) => {
    if (value == null || value === '') {
      return <span className="text-muted-foreground text-xs italic">-</span>;
    }

    switch (subtype) {
      case 'duration':
        return <DurationRenderer value={value} className={className} />;
      case 'progress':
        return <ProgressRenderer value={value} className={className} />;
      case 'qrcode':
        return <QRCodeRenderer value={value} className={className} />;
      case 'barcode':
        return <BarcodeRenderer value={value} className={className} />;
      case 'email':
        return <EmailRenderer value={value} className={className} />;
      case 'url':
        return <UrlRenderer value={value} className={className} />;
      case 'phone':
        return <PhoneRenderer value={value} className={className} />;
      default:
        return <span className={`text-sm text-foreground ${className}`}>{String(value)}</span>;
    }
  }
);
