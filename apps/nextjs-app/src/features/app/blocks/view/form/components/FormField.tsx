import { useFieldStaticGetter, useView } from '@teable/sdk/hooks';
import type { FormView, IFieldInstance } from '@teable/sdk/model';
import { useTranslation } from 'next-i18next';
import React, { type FC } from 'react';
import { tableConfig } from '@/features/i18n/table.config';
import { isProtectedField } from '../util';
import { FormCellEditor } from './FormCellEditor';

interface IFormFieldEditorProps {
  field: IFieldInstance;
  value: unknown;
  errors: Set<string>;
  onChange: (value: unknown) => void;
}

export const FormField: FC<IFormFieldEditorProps> = React.memo((props) => {
  const { field, value, errors, onChange } = props;
  const view = useView() as FormView | undefined;
  const activeViewId = view?.id;
  const getFieldStatic = useFieldStaticGetter();
  const { t } = useTranslation(tableConfig.i18nNamespaces);

  if (!activeViewId || !view) return null;

  const { id: fieldId, type, name, description, isLookup, aiConfig } = field;
  const Icon = getFieldStatic(type, {
    isLookup,
    isConditionalLookup: field.isConditionalLookup,
    hasAiConfig: Boolean(aiConfig),
  }).Icon;

  const isProtected = isProtectedField(field);
  const required = isProtected || view?.columnMeta[fieldId]?.required;
  const isError = errors.has(fieldId);
  const inputId = `form-field-input-${fieldId}`;

  return (
    <div className="relative w-full py-5" id={`form-field-${fieldId}`}>
      <div className="mb-2 flex w-full items-center overflow-hidden">
        <div className="flex h-6 shrink-0 items-center">
          <Icon className="size-4 shrink-0" />
        </div>
        <label
          htmlFor={inputId}
          className="ms-1 flex items-center gap-1 font-medium text-foreground cursor-pointer"
        >
          <span>{name}</span>
          {required && (
            <span className="text-destructive font-bold text-sm" aria-hidden="true">
              *
            </span>
          )}
        </label>
      </div>

      {description && (
        <div className="mb-2 whitespace-pre-line text-xs text-muted-foreground">{description}</div>
      )}

      <div
        id={inputId}
        aria-required={required ? true : undefined}
        aria-invalid={isError ? true : undefined}
      >
        <FormCellEditor
          cellValue={value}
          field={field}
          onChange={onChange}
          className={isError ? 'border-destructive focus-visible:ring-transparent' : ''}
        />
      </div>

      {isError && (
        <div role="alert" aria-live="polite" className="mt-1 text-xs text-destructive">
          {t('required')}
        </div>
      )}
    </div>
  );
});

FormField.displayName = 'FormField';
