/* eslint-disable jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */
import { DraggableHandle, EyeOff } from '@teable/icons';
import { CellEditor } from '@teable/sdk/components';
import { useFieldStaticGetter, useTableId, useView, useContentDir } from '@teable/sdk/hooks';
import type { FormView, IFieldInstance } from '@teable/sdk/model';
import {
  Label,
  Switch,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@teable/ui-lib/shadcn';
import { useTranslation } from 'next-i18next';
import type { FC } from 'react';
import { tableConfig } from '@/features/i18n/table.config';
import { isProtectedField } from '../util';

interface IFormFieldEditorProps {
  field: IFieldInstance;
}

export const FormFieldEditor: FC<IFormFieldEditorProps> = (props) => {
  const { field } = props;
  const view = useView() as FormView | undefined;
  const tableId = useTableId();
  const getFieldStatic = useFieldStaticGetter();
  const { t } = useTranslation(tableConfig.i18nNamespaces);
  const contentDir = useContentDir();

  if (!view || !tableId) return null;

  const { type, name, description, isComputed, isLookup, id: fieldId, aiConfig } = field;
  const isProtected = isProtectedField(field);
  const required = isProtected || view.columnMeta[fieldId]?.required;
  const Icon = getFieldStatic(type, {
    isLookup,
    isConditionalLookup: field.isConditionalLookup,
    hasAiConfig: Boolean(aiConfig),
  }).Icon;

  const onHidden = (event: React.MouseEvent<SVGSVGElement, MouseEvent>) => {
    event.stopPropagation();
    view.updateColumnMeta([
      {
        fieldId: fieldId,
        columnMeta: {
          visible: false,
        },
      },
    ]);
  };

  const onRequiredChange = (checked: boolean) => {
    view.updateColumnMeta([
      {
        fieldId: fieldId,
        columnMeta: {
          required: checked,
        },
      },
    ]);
  };

  const requiredSwitchId = `form-field-required-${fieldId}`;

  return (
    <div className="relative w-full px-8 py-5">
      <div className="mb-2 flex w-full items-center justify-between">
        <div className="flex overflow-hidden">
          <div className="flex h-6 shrink-0 items-center">
            <Icon className="size-4 shrink-0" />
          </div>
          <h3 dir={contentDir} className="mx-1">
            {name}
          </h3>
        </div>
        <div className="flex items-center">
          {!isComputed && (
            <div className="flex shrink-0 items-center" onClick={(e) => e.stopPropagation()}>
              <Label htmlFor={requiredSwitchId} className="font-normal">
                {t('required')}
              </Label>
              {isProtected ? (
                <TooltipProvider>
                  <Tooltip delayDuration={200}>
                    <TooltipTrigger asChild>
                      <span className="flex items-center">
                        <Switch
                          id={requiredSwitchId}
                          className="me-3 ms-2 cursor-not-allowed"
                          checked={required}
                          disabled={isProtected}
                        />
                        <EyeOff className="size-6 cursor-not-allowed rounded p-1 opacity-50" />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent sideOffset={8} className="max-w-xs">
                      {t('table:form.protectedFieldTip')}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              ) : (
                <Switch
                  id={requiredSwitchId}
                  className="me-3 ms-2"
                  checked={required}
                  onCheckedChange={onRequiredChange}
                />
              )}
            </div>
          )}
          {!isProtected && (
            <TooltipProvider>
              <Tooltip delayDuration={200}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={t('table:form.removeFromFormTip')}
                    className="size-6 flex items-center justify-center rounded p-1 hover:bg-accent text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    onClick={(e) => {
                      e.stopPropagation();
                      onHidden(e as any);
                    }}
                  >
                    <EyeOff className="size-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent sideOffset={8}>{t('table:form.removeFromFormTip')}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
        </div>
      </div>
      {description && (
        <div dir={contentDir} className="mb-2 whitespace-pre-line text-xs text-muted-foreground">
          {description}
        </div>
      )}
      <CellEditor field={field} wrapClassName="pointer-events-none" />
      {required && <span className="absolute start-[22px] top-5 text-destructive">*</span>}
      <DraggableHandle className="absolute start-1 top-6" />
    </div>
  );
};
