import { FieldType } from '@teable/core';
import type { IFieldInstance } from '@teable/sdk/model';

/**
 * Parses URL search parameters for Form View enhancements:
 * - prefill_<FieldName>=<value>: field prefilling
 * - hide_<FieldName>=true|1: visually hiding fields
 * - redirectUrl / redirect_url: submission redirect override
 */
export function parseFormUrlParams(searchParams: URLSearchParams): {
  prefillValues: Record<string, string>;
  hiddenFields: Set<string>;
  redirectUrl?: string;
} {
  const prefillValues: Record<string, string> = {};
  const hiddenFields = new Set<string>();
  let redirectUrl: string | undefined = undefined;

  for (const [key, value] of searchParams.entries()) {
    if (key.startsWith('prefill_')) {
      const fieldName = key.slice('prefill_'.length);
      prefillValues[fieldName] = value;
    } else if (key.startsWith('hide_')) {
      const fieldName = key.slice('hide_'.length);
      if (value.toLowerCase() === 'true' || value === '1') {
        hiddenFields.add(fieldName);
      }
    } else if (key === 'redirectUrl' || key === 'redirect_url') {
      redirectUrl = value;
    }
  }

  return { prefillValues, hiddenFields, redirectUrl };
}

/**
 * Multi-tier field key matching supporting:
 * 1. Exact Field ID (e.g. fldXXXXX)
 * 2. Exact Field Name
 * 3. Case-insensitive Field Name
 * 4. Normalized slug (ignoring spaces, underscores, and hyphens)
 */
export function findFieldByKey<T extends { id: string; name: string }>(
  fields: T[],
  key: string
): T | undefined {
  if (!fields.length || !key) return undefined;

  // 1. Exact ID match
  const byId = fields.find((f) => f.id === key);
  if (byId) return byId;

  // 2. Exact Name match
  const byName = fields.find((f) => f.name === key);
  if (byName) return byName;

  // 3. Case-insensitive Name match
  const keyLower = key.toLowerCase();
  const byNameLower = fields.find((f) => f.name.toLowerCase() === keyLower);
  if (byNameLower) return byNameLower;

  // 4. Normalized Name match (strip spaces, underscores, hyphens)
  const normalize = (str: string) => str.toLowerCase().replace(/[\s_-]+/g, '');
  const keyNormalized = normalize(key);
  return fields.find((f) => normalize(f.name) === keyNormalized);
}

/**
 * Coerces URL string parameter values to appropriate field types.
 */
export function coercePrefillValue(field: IFieldInstance, rawValue: string): unknown {
  if (field.type === FieldType.Checkbox) {
    const lower = rawValue.toLowerCase();
    if (lower === 'true' || lower === '1') return true;
    if (lower === 'false' || lower === '0') return false;
    return Boolean(rawValue);
  }
  if (field.type === FieldType.Number) {
    const num = Number(rawValue);
    return isNaN(num) ? rawValue : num;
  }
  return rawValue;
}

/**
 * Checks if a URL is a safe relative path on the same origin.
 * Protects against open-redirects and protocol-relative bypasses (e.g. '//evil.com' or '/\evil.com').
 */
export function isSafeRelativeUrl(urlStr: string): boolean {
  if (!urlStr || typeof urlStr !== 'string') return false;
  const trimmed = urlStr.trim();
  return trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\');
}

/**
 * Validates whether a URL string is safe for client-side redirection.
 * Supports:
 * - Safe relative paths (e.g. '/submitted', '/dashboard') when allowRelative is true
 * - Absolute http: and https: URLs
 */
export function isValidRedirectUrl(urlStr: string, allowRelative = true): boolean {
  if (!urlStr || typeof urlStr !== 'string') return false;
  const trimmed = urlStr.trim();

  if (allowRelative && isSafeRelativeUrl(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Resolves form submit completion behavior: redirects if a valid redirect URL is present,
 * or signals default toast/reset behavior.
 */
export function handleFormSubmitCompletion(options?: { redirectUrl?: string }): {
  shouldRedirect: boolean;
  targetUrl?: string;
} {
  if (options?.redirectUrl && isValidRedirectUrl(options.redirectUrl, true)) {
    return { shouldRedirect: true, targetUrl: options.redirectUrl };
  }
  return { shouldRedirect: false };
}

/**
 * Builds a form share URL with prefill and hide parameters.
 */
export function buildFormPrefillUrl(
  baseUrl: string,
  prefills: Array<{ fieldKey: string; value: string; hide?: boolean }>
): string {
  try {
    const base = baseUrl.startsWith('http://') || baseUrl.startsWith('https://')
      ? baseUrl
      : typeof window !== 'undefined'
      ? `${window.location.origin}${baseUrl.startsWith('/') ? '' : '/'}${baseUrl}`
      : `https://app.teable.io/${baseUrl}`;
    const url = new URL(base);
    for (const item of prefills) {
      if (item.fieldKey && item.value !== undefined && item.value !== '') {
        url.searchParams.set(`prefill_${item.fieldKey}`, item.value);
      }
      if (item.fieldKey && item.hide) {
        url.searchParams.set(`hide_${item.fieldKey}`, 'true');
      }
    }
    return url.toString();
  } catch {
    const params = new URLSearchParams();
    for (const item of prefills) {
      if (item.fieldKey && item.value !== undefined && item.value !== '') {
        params.set(`prefill_${item.fieldKey}`, item.value);
      }
      if (item.fieldKey && item.hide) {
        params.set(`hide_${item.fieldKey}`, 'true');
      }
    }
    const query = params.toString();
    return query ? `${baseUrl}?${query}` : baseUrl;
  }
}

