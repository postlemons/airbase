declare module 'react-barcode' {
  import * as React from 'react';

  export interface BarcodeProps {
    value: string;
    renderer?: 'canvas' | 'svg' | 'img';
    format?:
      | 'CODE39'
      | 'CODE128'
      | 'CODE128A'
      | 'CODE128B'
      | 'CODE128C'
      | 'EAN13'
      | 'EAN8'
      | 'EAN5'
      | 'EAN2'
      | 'UPC'
      | 'UPCE'
      | 'ITF14'
      | 'ITF'
      | 'MSI'
      | 'MSI10'
      | 'MSI11'
      | 'MSI1010'
      | 'MSI1110'
      | 'pharmacode'
      | 'codabar';
    width?: number;
    height?: number;
    displayValue?: boolean;
    fontOptions?: string;
    font?: string;
    textAlign?: string;
    textPosition?: string;
    textMargin?: number;
    fontSize?: number;
    background?: string;
    lineColor?: string;
    margin?: number;
    marginTop?: number;
    marginBottom?: number;
    marginLeft?: number;
    marginRight?: number;
    flat?: boolean;
    className?: string;
    style?: React.CSSProperties;
  }

  const Barcode: React.FC<BarcodeProps>;
  export default Barcode;
}
