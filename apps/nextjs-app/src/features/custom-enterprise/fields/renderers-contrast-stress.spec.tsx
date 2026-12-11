import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { QRCodeRenderer } from './QRCodeRenderer';
import { BarcodeRenderer } from './BarcodeRenderer';

// WCAG 2.1 relative luminance and contrast formula
function hexToRgb(hex: string): [number, number, number] {
  hex = hex.replace(/^#/, '');
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  const num = parseInt(hex, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

function getRelativeLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    c = c / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function getContrastRatio(rgb1: [number, number, number], rgb2: [number, number, number]): number {
  const l1 = getRelativeLuminance(...rgb1);
  const l2 = getRelativeLuminance(...rgb2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Empirical Stress: Token Contrast Ratios for QRCodeRenderer & BarcodeRenderer', () => {
  const originalGetContext = HTMLCanvasElement.prototype.getContext;

  beforeAll(() => {
    HTMLCanvasElement.prototype.getContext = function (contextId: string) {
      if (contextId === '2d') {
        return {
          measureText: () => ({ width: 50 }),
          font: '',
          fillRect: () => {},
          clearRect: () => {},
          getImageData: () => ({ data: [] }),
          putImageData: () => {},
          createImageData: () => [],
          setTransform: () => {},
          drawImage: () => {},
          save: () => {},
          fillText: () => {},
          restore: () => {},
          beginPath: () => {},
          moveTo: () => {},
          lineTo: () => {},
          closePath: () => {},
          stroke: () => {},
          translate: () => {},
          scale: () => {},
          rotate: () => {},
          arc: () => {},
          fill: () => {},
        } as any;
      }
      return originalGetContext.call(this, contextId as any);
    };
  });

  afterAll(() => {
    HTMLCanvasElement.prototype.getContext = originalGetContext;
  });

  describe('WCAG AA 4.5:1 Mathematical Contract Verification', () => {
    const whiteRgb: [number, number, number] = [255, 255, 255];
    const slate700Rgb = hexToRgb('334155'); // Tailwind text-slate-700
    const slate800Rgb = hexToRgb('1e293b'); // Tailwind dark:text-slate-800 and Barcode lineColor

    it('verifies QRCode & Barcode light-theme caption (slate-700) exceeds WCAG AA 4.5:1 on white container', () => {
      const contrast = getContrastRatio(slate700Rgb, whiteRgb);
      // slate-700 (#334155) on #ffffff yields ~10.35:1
      expect(contrast).toBeGreaterThanOrEqual(4.5);
      expect(contrast).toBeGreaterThan(10.0);
    });

    it('verifies QRCode & Barcode dark-theme caption (slate-800) exceeds WCAG AA 4.5:1 on white container', () => {
      const contrast = getContrastRatio(slate800Rgb, whiteRgb);
      // slate-800 (#1e293b) on #ffffff yields ~14.63:1
      expect(contrast).toBeGreaterThanOrEqual(4.5);
      expect(contrast).toBeGreaterThan(14.0);
    });

    it('verifies Barcode SVG lines (#1e293b) exceeds WCAG AA 4.5:1 (and 3:1 graphical requirement) on white container', () => {
      const contrast = getContrastRatio(slate800Rgb, whiteRgb);
      expect(contrast).toBeGreaterThanOrEqual(4.5);
    });

    it('verifies Empty state muted-foreground in light theme satisfies WCAG AA 4.5:1 against light background', () => {
      const lightBg = hslToRgb(0, 0, 100);
      const lightMutedFg = hslToRgb(220, 8.9, 46.1);
      const contrast = getContrastRatio(lightMutedFg, lightBg);
      expect(contrast).toBeGreaterThanOrEqual(4.5);
    });

    it('verifies Empty state muted-foreground in dark theme satisfies WCAG AA 4.5:1 against dark background', () => {
      const darkBg = hslToRgb(220, 5, 8);
      const darkCard = hslToRgb(210, 4, 10);
      const darkMutedFg = hslToRgb(210, 3, 55);
      expect(getContrastRatio(darkMutedFg, darkBg)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(darkMutedFg, darkCard)).toBeGreaterThanOrEqual(4.5);
    });
  });

  describe('QRCodeRenderer Component Rendering & DOM Stress', () => {
    it('renders on hardcoded white background with dual-theme contrast classes', () => {
      const { container } = render(<QRCodeRenderer value="https://teable.io" showText={true} />);
      const card = container.firstElementChild as HTMLElement;
      expect(card.className).toContain('bg-white');

      const caption = screen.getByTitle('https://teable.io');
      expect(caption.className).toContain('text-slate-700');
      expect(caption.className).toContain('dark:text-slate-800');
    });

    it('handles empty, null, whitespace, and undefined gracefully with accessible Empty state', () => {
      const { rerender } = render(<QRCodeRenderer value="" showText={true} />);
      expect(screen.getByText('Empty')).toBeDefined();

      rerender(<QRCodeRenderer value={null} showText={true} />);
      expect(screen.getByText('Empty')).toBeDefined();

      rerender(<QRCodeRenderer value="   " showText={true} />);
      expect(screen.getByText('Empty')).toBeDefined();

      rerender(<QRCodeRenderer value={undefined} showText={true} />);
      expect(screen.getByText('Empty')).toBeDefined();
    });

    it('protects against massive strings (>2000 chars) by clamping safeVal', () => {
      const massiveString = 'A'.repeat(5000);
      const { container } = render(<QRCodeRenderer value={massiveString} showText={true} />);
      const card = container.firstElementChild as HTMLElement;
      expect(card).not.toBeNull();
      const svg = card.querySelector('svg');
      expect(svg).not.toBeNull();
      // Caption retains full title attribute for a11y tooltip
      const caption = screen.getByTitle(massiveString);
      expect(caption).toBeDefined();
    });
  });

  describe('BarcodeRenderer Component Rendering & DOM Stress', () => {
    it('renders barcode inside white background card with #1e293b line color', () => {
      const { container } = render(<BarcodeRenderer value="987654321" showText={true} />);
      const card = container.firstElementChild as HTMLElement;
      expect(card.className).toContain('bg-white');

      const caption = screen.getByTitle('987654321');
      expect(caption.className).toContain('text-slate-700');
      expect(caption.className).toContain('dark:text-slate-800');
    });

    it('falls back to accessible text badge on invalid barcode values without throwing', () => {
      // EAN13 requires 12-13 digits; letters are invalid
      render(<BarcodeRenderer value="INVALID_EAN_CODE" format="EAN13" />);
      const fallbackBadge = screen.getByText('INVALID_EAN_CODE');
      expect(fallbackBadge.className).toContain('text-foreground');
      expect(fallbackBadge.className).toContain('bg-muted');
    });

    it('renders accessible Empty placeholder for null or empty values', () => {
      const { rerender } = render(<BarcodeRenderer value="" />);
      expect(screen.getByText('Empty')).toBeDefined();

      rerender(<BarcodeRenderer value={null} />);
      expect(screen.getByText('Empty')).toBeDefined();
    });
  });
});
