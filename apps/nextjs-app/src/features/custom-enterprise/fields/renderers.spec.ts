import { describe, it, expect } from 'vitest';
import {
  formatDuration,
  clampProgress,
  isValidEmail,
  isValidUrl,
  isValidPhone,
  isValidBarcodeValue,
  DurationRenderer,
  ProgressRenderer,
  QRCodeRenderer,
  BarcodeRenderer,
  EmailRenderer,
  UrlRenderer,
  PhoneRenderer,
  SpecializedFieldRenderer,
} from './index';

describe('Specialized Field Renderers & Formatters (Unit)', () => {
  describe('Export verification', () => {
    it('successfully exports all specialized renderer components and utilities', () => {
      expect(DurationRenderer).toBeDefined();
      expect(ProgressRenderer).toBeDefined();
      expect(QRCodeRenderer).toBeDefined();
      expect(BarcodeRenderer).toBeDefined();
      expect(EmailRenderer).toBeDefined();
      expect(UrlRenderer).toBeDefined();
      expect(PhoneRenderer).toBeDefined();
      expect(SpecializedFieldRenderer).toBeDefined();
    });
  });

  describe('Duration formatting', () => {
    it('formats total seconds into HH:MM:SS', () => {
      expect(formatDuration(0)).toBe('00:00:00');
      expect(formatDuration(59)).toBe('00:00:59');
      expect(formatDuration(65)).toBe('00:01:05');
      expect(formatDuration(3665)).toBe('01:01:05');
      expect(formatDuration(86400)).toBe('24:00:00');
    });

    it('clamps negative numbers to 00:00:00', () => {
      expect(formatDuration(-10)).toBe('00:00:00');
      expect(formatDuration(null)).toBe('00:00:00');
      expect(formatDuration('invalid')).toBe('00:00:00');
    });
  });

  describe('Progress clamping', () => {
    it('clamps numbers to [0, 100]', () => {
      expect(clampProgress(0)).toBe(0);
      expect(clampProgress(45)).toBe(45);
      expect(clampProgress(100)).toBe(100);
      expect(clampProgress(-15)).toBe(0);
      expect(clampProgress(150)).toBe(100);
    });

    it('handles non-numeric values by returning 0', () => {
      expect(clampProgress('not-a-num')).toBe(0);
      expect(clampProgress(null)).toBe(0);
      expect(clampProgress(undefined)).toBe(0);
    });
  });

  describe('Validation utilities', () => {
    it('validates RFC 5322 emails', () => {
      expect(isValidEmail('alice@example.com')).toBe(true);
      expect(isValidEmail('user.name+tag@sub.domain.co')).toBe(true);
      expect(isValidEmail('invalid-email')).toBe(false);
      expect(isValidEmail('@missinguser.com')).toBe(false);
      expect(isValidEmail('missingdomain@')).toBe(false);
      expect(isValidEmail('')).toBe(false);
    });

    it('validates HTTP and HTTPS URLs', () => {
      expect(isValidUrl('https://teable.io')).toBe(true);
      expect(isValidUrl('http://localhost:3000/base')).toBe(true);
      expect(isValidUrl('ftp://ftp.example.com')).toBe(false);
      expect(isValidUrl('javascript:alert(1)')).toBe(false);
      expect(isValidUrl('not-a-url')).toBe(false);
    });

    it('validates international and formatted phone numbers', () => {
      expect(isValidPhone('+1 (555) 123-4567')).toBe(true);
      expect(isValidPhone('+44 20 7946 0958')).toBe(true);
      expect(isValidPhone('1234567890')).toBe(true);
      expect(isValidPhone('123')).toBe(false); // too short
      expect(isValidPhone('not-a-phone-number')).toBe(false);
    });

    it('validates barcode values according to standard format specifications', () => {
      // CODE128 (ASCII 0-127)
      expect(isValidBarcodeValue('ABC-12345', 'CODE128')).toBe(true);
      expect(isValidBarcodeValue('Teable-Enterprise-2026', 'CODE128')).toBe(true);
      expect(isValidBarcodeValue('Invalid-Non-ASCII-🚀', 'CODE128')).toBe(false);
      expect(isValidBarcodeValue('', 'CODE128')).toBe(false);

      // EAN13 (12 or 13 digits)
      expect(isValidBarcodeValue('123456789012', 'EAN13')).toBe(true);
      expect(isValidBarcodeValue('1234567890123', 'EAN13')).toBe(true);
      expect(isValidBarcodeValue('12345', 'EAN13')).toBe(false);
      expect(isValidBarcodeValue('123456789012A', 'EAN13')).toBe(false);

      // UPC (11 or 12 digits)
      expect(isValidBarcodeValue('12345678901', 'UPC')).toBe(true);
      expect(isValidBarcodeValue('123456789012', 'UPC')).toBe(true);
      expect(isValidBarcodeValue('12345', 'UPC')).toBe(false);
      expect(isValidBarcodeValue('12345678901X', 'UPC')).toBe(false);
    });
  });
});
