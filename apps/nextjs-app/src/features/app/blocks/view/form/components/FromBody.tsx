import { Loader2 } from '@teable/icons';
import { LocalStorageKeys } from '@teable/sdk/config';
import { useFields, useTableId, useView } from '@teable/sdk/hooks';
import { type FormView } from '@teable/sdk/model';
import { Button, cn } from '@teable/ui-lib/shadcn';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import { omit } from 'lodash';
import { useTranslation } from 'next-i18next';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalStorage, useMap, useSet } from 'react-use';
import { usePreviewUrl } from '@/features/app/hooks/usePreviewUrl';
import {
  parseFormUrlParams,
  findFieldByKey,
  coercePrefillValue,
  handleFormSubmitCompletion,
  isSafeRelativeUrl,
} from '@/features/custom-enterprise/form/form-url-params';
import { tableConfig } from '@/features/i18n/table.config';
import { generateUniqLocalKey, isProtectedField } from '../util';
import { FormField } from './FormField';

interface IFormBodyProps {
  className?: string;
  submit?: (fields: Record<string, unknown>) => Promise<void>;
}

export const FormBody = (props: IFormBodyProps) => {
  const { className, submit } = props;
  const tableId = useTableId();
  const view = useView() as FormView | undefined;
  const fields = useFields();
  const { t } = useTranslation(tableConfig.i18nNamespaces);
  const localKey = generateUniqLocalKey(tableId, view?.id);
  const [formDataMap, setFormDataMap] = useLocalStorage<Record<string, Record<string, unknown>>>(
    LocalStorageKeys.ViewFromData,
    {}
  );
  const [formData, { set: setFormData, setAll: initFormData, remove: removeFormData }] = useMap<
    Record<string, unknown>
  >(formDataMap?.[localKey] ?? {});
  const [errors, { add: addError, remove: removeError, reset: resetErrors }] = useSet<string>(
    new Set([])
  );
  const [loading, setLoading] = useState(false);
  const previewUrl = usePreviewUrl();
  const storageTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (storageTimerRef.current) {
        clearTimeout(storageTimerRef.current);
      }
    };
  }, []);

  const [urlHiddenFieldIds, setUrlHiddenFieldIds] = useState<Set<string>>(new Set());
  const [urlRedirectUrl, setUrlRedirectUrl] = useState<string | undefined>();

  useEffect(() => {
    if (typeof window === 'undefined' || !fields.length) return;
    const searchParams = new URLSearchParams(window.location.search);
    const { prefillValues, hiddenFields, redirectUrl } = parseFormUrlParams(searchParams);

    if (redirectUrl) {
      setUrlRedirectUrl(redirectUrl);
    }

    const resolvedHiddenIds = new Set<string>();
    for (const hiddenKey of hiddenFields) {
      const matched = findFieldByKey(fields, hiddenKey);
      if (matched) {
        resolvedHiddenIds.add(matched.id);
      }
    }
    setUrlHiddenFieldIds(resolvedHiddenIds);

    for (const [prefillKey, rawVal] of Object.entries(prefillValues)) {
      const matched = findFieldByKey(fields, prefillKey);
      if (matched) {
        const coerced = coercePrefillValue(matched, rawVal);
        setFormData(matched.id, coerced);
      }
    }
  }, [fields, setFormData]);

  const formFields = useMemo(
    () => fields.filter(({ isComputed, isLookup }) => !isComputed && !isLookup),
    [fields]
  );

  const renderedFields = useMemo(
    () => formFields.filter((field) => !urlHiddenFieldIds.has(field.id)),
    [formFields, urlHiddenFieldIds]
  );

  if (view == null) return null;

  const { name, description, columnMeta } = view;

  const onChange = (fieldId: string, value: unknown) => {
    if (errors.has(fieldId) && value != null && value != '') {
      removeError(fieldId);
    }

    if (storageTimerRef.current) {
      clearTimeout(storageTimerRef.current);
    }

    if (value == null) {
      removeFormData(fieldId);
      storageTimerRef.current = setTimeout(() => {
        setFormDataMap({ ...formDataMap, [localKey]: omit(formData, fieldId) });
      }, 300);
      return;
    }

    setFormData(fieldId, value);

    // Debounce store to local storage to prevent main-thread freezing on low-end devices
    storageTimerRef.current = setTimeout(() => {
      setFormDataMap({
        ...formDataMap,
        [localKey]: {
          ...formData,
          [fieldId]: value,
        },
      });
    }, 300);
  };

  const onVerify = () => {
    resetErrors();

    const requiredFieldIds = renderedFields.reduce((acc, field) => {
      // Mirror the required marker in FormField: a not-null field that carries a
      // default value is not required here — the submission omits it and the
      // record takes the field default (the backend fills defaults for missing
      // fields). Only the form's own required switch keeps it mandatory.
      if (isProtectedField(field) || columnMeta[field.id]?.required) acc.push(field.id);
      return acc;
    }, [] as string[]);

    if (!requiredFieldIds.length) return true;

    let firstErrorFieldId = '';

    requiredFieldIds.forEach((fieldId) => {
      if (formData[fieldId] != null) return;
      if (!firstErrorFieldId) firstErrorFieldId = fieldId;
      addError(fieldId);
    });

    if (!firstErrorFieldId) return true;

    document
      .getElementById(`form-field-${firstErrorFieldId}`)
      ?.scrollIntoView({ behavior: 'smooth' });
    return false;
  };

  const onReset = () => {
    setLoading(false);
    initFormData({});
    setFormDataMap(omit(formDataMap, [localKey]));
  };

  const onSubmit = async () => {
    if (!onVerify()) return;

    setLoading(true);
    try {
      if (submit) {
        const finalData = formFields.reduce(
          (acc, field) => {
            acc[field.id] = formData[field.id];
            return acc;
          },
          {} as Record<string, unknown>
        );
        await submit(finalData);

        // Only permit search param redirects for safe same-origin relative paths (blocks open redirects)
        const safeQueryRedirect =
          urlRedirectUrl && isSafeRelativeUrl(urlRedirectUrl) ? urlRedirectUrl : undefined;
        const targetUrl = safeQueryRedirect || view?.options?.redirectUrl;
        const completion = handleFormSubmitCompletion({ redirectUrl: targetUrl });
        if (completion.shouldRedirect && completion.targetUrl) {
          window.location.assign(completion.targetUrl);
        } else {
          setTimeout(() => {
            onReset();
            toast.success(t('actions.submitSucceed'));
          }, 1000);
        }
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to submit form');
    } finally {
      setLoading(false);
    }
  };

  const { coverUrl, logoUrl, submitLabel } = view?.options ?? {};

  return (
    <div className={className}>
      <div
        className={cn(
          'relative h-36 w-full',
          !coverUrl &&
            'bg-gradient-to-tr from-green-400 via-blue-400 to-blue-600 dark:from-green-600 dark:via-blue-600 dark:to-blue-900'
        )}
      >
        {coverUrl && (
          <img
            src={previewUrl(coverUrl)}
            alt="card cover"
            className="absolute inset-0 size-full object-cover"
          />
        )}
      </div>

      {logoUrl && (
        <div className="group absolute start-1/2 top-[104px] ms-[-40px] size-20">
          <img
            className="absolute inset-0 size-full rounded-lg object-cover shadow-sm"
            src={previewUrl(logoUrl)}
            alt="form logo"
          />
        </div>
      )}

      <div
        className={cn(
          'mb-6 w-full px-6 text-center text-3xl leading-9 sm:px-12',
          logoUrl ? 'mt-16' : 'mt-8'
        )}
        style={{ overflowWrap: 'break-word' }}
      >
        {name ?? t('untitled')}
      </div>

      {description && (
        <div className="mb-4 w-full whitespace-pre-line px-6 sm:px-12 text-muted-foreground">
          {description}
        </div>
      )}

      {Boolean(renderedFields.length) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
          className="w-full px-6 sm:px-12"
        >
          {renderedFields.map((field) => {
            const { id: fieldId } = field;
            return (
              <FormField
                key={fieldId}
                field={field}
                value={formData[fieldId] ?? null}
                errors={errors}
                onChange={(value) => onChange(fieldId, value)}
              />
            );
          })}

          <div className="mb-12 mt-8 flex w-full justify-center sm:mb-0 sm:px-12">
            <Button
              type="submit"
              className="w-full text-base sm:w-56"
              size={'lg'}
              disabled={loading || !submit}
            >
              {loading && <Loader2 className="size-4 animate-spin" />}
              {submitLabel || t('common:actions.submit')}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
};
