import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import {
  QRCodeRenderer,
  BarcodeRenderer,
  EmailRenderer,
  UrlRenderer,
  PhoneRenderer,
  SpecializedFieldRenderer,
} from './index';

describe('Field Renderers A11y, Contrast & Tokens (Unit)', () => {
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
  describe('QRCodeRenderer', () => {
    it('applies dark-mode contrast classes to caption text inside white container', () => {
      render(<QRCodeRenderer value="https://example.com" showText={true} />);
      const caption = screen.getByTitle('https://example.com');
      expect(caption.className).toContain('text-slate-700');
      expect(caption.className).toContain('dark:text-slate-800');
    });
  });

  describe('BarcodeRenderer', () => {
    it('renders caption with WCAG AA dark-mode contrast classes when showText is enabled', () => {
      render(<BarcodeRenderer value="12345678" showText={true} />);
      const caption = screen.getByTitle('12345678');
      expect(caption.className).toContain('text-slate-700');
      expect(caption.className).toContain('dark:text-slate-800');
    });
  });

  describe('EmailRenderer', () => {
    it('includes dark-mode contrast variant dark:text-amber-400 for invalid email values', () => {
      render(<EmailRenderer value="invalid-email-string" />);
      const link = screen.getByRole('link');
      expect(link.className).toContain('text-amber-600');
      expect(link.className).toContain('dark:text-amber-400');
    });

    it('includes focus-visible ring styles for keyboard navigation', () => {
      render(<EmailRenderer value="user@example.com" />);
      const link = screen.getByRole('link');
      expect(link.className).toContain('focus-visible:ring-2');
      expect(link.className).toContain('focus-visible:ring-ring');
      expect(link.className).toContain('focus-visible:outline-none');
    });
  });

  describe('UrlRenderer', () => {
    it('includes dark:text-amber-400 alongside text-amber-600 for invalid URLs', () => {
      const { container } = render(<UrlRenderer value="not-a-valid-url" />);
      const warningSpan = container.querySelector('span.text-amber-600');
      expect(warningSpan).not.toBeNull();
      expect(warningSpan?.className).toContain('dark:text-amber-400');
    });

    it('includes focus-visible ring styles and aria-hidden on external icon', () => {
      const { container } = render(<UrlRenderer value="https://example.com" />);
      const link = screen.getByRole('link');
      expect(link.className).toContain('focus-visible:ring-2');
      expect(link.className).toContain('focus-visible:ring-ring');
      expect(link.className).toContain('focus-visible:outline-none');

      const iconSpan = container.querySelector('span[aria-hidden="true"]');
      expect(iconSpan).not.toBeNull();
      expect(iconSpan?.textContent).toBe('↗');
    });
  });

  describe('PhoneRenderer', () => {
    it('includes dark:text-amber-400 alongside text-amber-600 for invalid phone numbers', () => {
      render(<PhoneRenderer value="123" />);
      const link = screen.getByRole('link');
      expect(link.className).toContain('text-amber-600');
      expect(link.className).toContain('dark:text-amber-400');
    });

    it('includes focus-visible ring styles for keyboard accessibility', () => {
      render(<PhoneRenderer value="+1 (555) 123-4567" />);
      const link = screen.getByRole('link');
      expect(link.className).toContain('focus-visible:ring-2');
      expect(link.className).toContain('focus-visible:ring-ring');
      expect(link.className).toContain('focus-visible:outline-none');
    });
  });

  describe('SpecializedFieldRenderer duration subtype', () => {
    it('renders duration subtype with HH:MM:SS format', () => {
      const { container } = render(
        <SpecializedFieldRenderer subtype="duration" value={3665} />
      );
      expect(container.textContent).toContain('01:01:05');
    });
  });
});
