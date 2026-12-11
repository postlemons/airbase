import { Check, Copy, EyeOff, HelpCircle, Link, Settings, X } from '@teable/icons';
import { useFieldStaticGetter, useFields, useView } from '@teable/sdk/hooks';
import type { FormView, IFieldInstance } from '@teable/sdk/model';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  cn,
} from '@teable/ui-lib/shadcn';
import React, { useState, useEffect, useMemo } from 'react';
import {
  buildFormPrefillUrl,
  isValidRedirectUrl,
} from '@/features/custom-enterprise/form/form-url-params';
import { useFormSettingsStore } from '../store/useFormSettingsStore';

interface IFormSettingsPanelProps {
  className?: string;
  onUploadCover?: () => void;
  onUploadLogo?: () => void;
}

export const FormSettingsPanel: React.FC<IFormSettingsPanelProps> = ({
  className,
  onUploadCover,
  onUploadLogo,
}) => {
  const view = useView() as FormView | undefined;
  const visibleFields = useFields();
  const allFields = useFields({ withHidden: true, withDenied: true });
  const getFieldStatic = useFieldStaticGetter();

  const { isOpen, toggleOpen, selectedFieldId, setSelectedFieldId, activeTab, setActiveTab } =
    useFormSettingsStore();

  // Local state for form options
  const [submitLabel, setSubmitLabel] = useState(view?.options?.submitLabel || 'Submit');
  const [redirectUrl, setRedirectUrl] = useState(view?.options?.redirectUrl || '');
  const [redirectUrlError, setRedirectUrlError] = useState<string | null>(null);

  // URL Prefill Builder state
  const [prefillFieldId, setPrefillFieldId] = useState<string>('');
  const [prefillValue, setPrefillValue] = useState<string>('');
  const [prefillHide, setPrefillHide] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedParam, setCopiedParam] = useState(false);

  useEffect(() => {
    if (view?.options) {
      setSubmitLabel(view.options.submitLabel || 'Submit');
      setRedirectUrl(view.options.redirectUrl || '');
    }
  }, [view?.options]);

  useEffect(() => {
    if (visibleFields.length > 0 && !prefillFieldId) {
      setPrefillFieldId(visibleFields[0].id);
    }
  }, [visibleFields, prefillFieldId]);

  if (!view || !isOpen) return null;

  // Selected field for inspector
  const activeField: IFieldInstance | undefined =
    selectedFieldId ? allFields.find((f) => f.id === selectedFieldId) : undefined;

  const ActiveFieldIcon = activeField
    ? getFieldStatic(activeField.type, {
        isLookup: activeField.isLookup,
        hasAiConfig: Boolean(activeField.aiConfig),
      }).Icon
    : null;

  const handleRedirectUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.trim();
    setRedirectUrl(val);
    if (!val) {
      setRedirectUrlError(null);
    } else if (!isValidRedirectUrl(val, true)) {
      setRedirectUrlError('URL must start with /, http://, or https://');
    } else {
      setRedirectUrlError(null);
    }
  };

  const handleRedirectUrlBlur = async () => {
    if (redirectUrl === (view.options?.redirectUrl || '')) return;
    if (redirectUrl && !isValidRedirectUrl(redirectUrl, true)) return;
    await view.updateOption({ redirectUrl: redirectUrl || undefined });
  };

  const handleSubmitLabelChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSubmitLabel(e.target.value);
  };

  const handleSubmitLabelBlur = async () => {
    const trimmed = submitLabel.trim() || 'Submit';
    if (trimmed === (view.options?.submitLabel || 'Submit')) return;
    await view.updateOption({ submitLabel: trimmed });
    setSubmitLabel(trimmed);
  };

  // Prefill link generator
  const targetPrefillField = useMemo(
    () => allFields.find((f) => f.id === prefillFieldId),
    [allFields, prefillFieldId]
  );
  const prefillKey = targetPrefillField ? targetPrefillField.name : '';
  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://app.teable.io';
  const shareBasePath = view.shareId
    ? `/share/${view.shareId}`
    : typeof window !== 'undefined'
    ? window.location.pathname
    : '';
  const generatedPrefillUrl = useMemo(
    () =>
      buildFormPrefillUrl(`${currentOrigin}${shareBasePath}`, [
        { fieldKey: prefillKey, value: prefillValue, hide: prefillHide },
      ]),
    [currentOrigin, shareBasePath, prefillKey, prefillValue, prefillHide]
  );

  const handleCopyLink = () => {
    if (typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(generatedPrefillUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleCopyParam = () => {
    if (typeof navigator !== 'undefined' && targetPrefillField) {
      navigator.clipboard.writeText(`prefill_${targetPrefillField.name}`);
      setCopiedParam(true);
      setTimeout(() => setCopiedParam(false), 2000);
    }
  };

  return (
    <div
      className={cn(
        'flex h-full w-80 shrink-0 flex-col border-s bg-background text-foreground transition-all duration-200 shadow-sm z-10',
        className
      )}
    >
      {/* Header */}
      <div className="flex h-12 items-center justify-between border-b px-4 py-2">
        <div className="flex items-center gap-2">
          <Settings className="size-4 text-muted-foreground" />
          <span className="font-semibold text-sm">Form Settings</span>
        </div>
        <Button
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground hover:text-foreground"
          onClick={toggleOpen}
          aria-label="Close settings"
        >
          <X className="size-4" />
        </Button>
      </div>

      {/* Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'form' | 'field')}
        className="flex flex-1 flex-col overflow-hidden"
      >
        <div className="border-b px-4 pt-2">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="form" className="text-xs">
              Form Settings
            </TabsTrigger>
            <TabsTrigger value="field" className="text-xs">
              Field Inspector
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Tab 1: Form Configuration */}
        <TabsContent value="form" className="flex-1 overflow-hidden p-0 m-0">
          <ScrollArea className="h-full px-4 py-3">
            <div className="space-y-6 pb-6">
              {/* Submission Options */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-medium text-xs uppercase tracking-wider text-muted-foreground">
                    Submission
                  </h4>
                  <Badge variant="outline" className="text-[10px] font-normal">
                    Actions
                  </Badge>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="submit-btn-label" className="text-xs font-normal">
                    Submit Button Text
                  </Label>
                  <Input
                    id="submit-btn-label"
                    value={submitLabel}
                    onChange={handleSubmitLabelChange}
                    onBlur={handleSubmitLabelBlur}
                    placeholder="Submit"
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="redirect-url-input" className="text-xs font-normal">
                      Redirect on Submission
                    </Label>
                    <TooltipProvider>
                      <Tooltip delayDuration={200}>
                        <TooltipTrigger asChild>
                          <HelpCircle className="size-3.5 text-muted-foreground cursor-pointer" />
                        </TooltipTrigger>
                        <TooltipContent side="left" className="max-w-xs text-xs">
                          Redirect respondents to a custom landing page or thank-you site after form submission.
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                  <Input
                    id="redirect-url-input"
                    value={redirectUrl}
                    onChange={handleRedirectUrlChange}
                    onBlur={handleRedirectUrlBlur}
                    placeholder="https://example.com/thank-you"
                    className={cn('h-8 text-xs font-mono', redirectUrlError && 'border-red-500 focus-visible:ring-red-500')}
                  />
                  {redirectUrlError && (
                    <p className="text-[11px] text-red-500">{redirectUrlError}</p>
                  )}
                  {redirectUrl && !redirectUrlError && (
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <Check className="size-3" /> Valid redirect URL
                      </span>
                      <a
                        href={redirectUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-primary hover:underline flex items-center gap-1"
                      >
                        <Link className="size-3" /> Test URL
                      </a>
                    </div>
                  )}
                </div>
              </div>

              <Separator />

              {/* Branding & Header */}
              <div className="space-y-3">
                <h4 className="font-medium text-xs uppercase tracking-wider text-muted-foreground">
                  Branding & Header
                </h4>

                <div className="flex items-center justify-between py-1">
                  <div>
                    <p className="text-xs font-medium">Cover Banner</p>
                    <p className="text-[11px] text-muted-foreground">
                      {view.options?.coverUrl ? 'Custom image uploaded' : 'Default gradient'}
                    </p>
                  </div>
                  {onUploadCover && (
                    <Button variant="outline" size="sm" className="h-7 text-xs" onClick={onUploadCover}>
                      Change
                    </Button>
                  )}
                </div>

                <div className="flex items-center justify-between py-1">
                  <div>
                    <p className="text-xs font-medium">Logo Avatar</p>
                    <p className="text-[11px] text-muted-foreground">
                      {view.options?.logoUrl ? 'Custom logo uploaded' : 'None'}
                    </p>
                  </div>
                  {onUploadLogo && (
                    <Button variant="outline" size="sm" className="h-7 text-xs" onClick={onUploadLogo}>
                      Change
                    </Button>
                  )}
                </div>
              </div>

              <Separator />

              {/* Airtable-Style URL Prefill Builder */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-medium text-xs uppercase tracking-wider text-muted-foreground">
                    URL Prefill Builder
                  </h4>
                  <Badge variant="secondary" className="text-[10px] font-normal">
                    Airtable Style
                  </Badge>
                </div>
                <p className="text-[11px] text-muted-foreground leading-normal">
                  Generate links that automatically populate field values or hide fields for specific respondents.
                </p>

                <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-normal">Select Field to Prefill</Label>
                    <Select value={prefillFieldId} onValueChange={setPrefillFieldId}>
                      <SelectTrigger className="h-8 text-xs bg-background">
                        <SelectValue placeholder="Select field" />
                      </SelectTrigger>
                      <SelectContent>
                        {visibleFields.map((field) => (
                          <SelectItem key={field.id} value={field.id} className="text-xs">
                            {field.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-normal">Prefill Value</Label>
                    <Input
                      value={prefillValue}
                      onChange={(e) => setPrefillValue(e.target.value)}
                      placeholder="e.g. John Doe or user@domain.com"
                      className="h-8 text-xs bg-background"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <Label htmlFor="hide-prefill-field" className="text-[11px] font-normal cursor-pointer">
                      Hide field when prefilled
                    </Label>
                    <Switch
                      id="hide-prefill-field"
                      checked={prefillHide}
                      onCheckedChange={setPrefillHide}
                      className="scale-75"
                    />
                  </div>

                  <div className="pt-2">
                    <Label className="text-[10px] font-mono uppercase text-muted-foreground">Generated URL</Label>
                    <div className="mt-1 rounded bg-background p-2 font-mono text-[11px] break-all border border-border text-foreground">
                      {generatedPrefillUrl}
                    </div>
                  </div>

                  <div className="flex gap-2 pt-1">
                    <Button
                      size="sm"
                      className="w-full h-8 text-xs flex items-center justify-center gap-1.5"
                      onClick={handleCopyLink}
                    >
                      {copiedLink ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                      {copiedLink ? 'Copied Link!' : 'Copy Prefilled Link'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs shrink-0"
                      onClick={handleCopyParam}
                      title="Copy URL parameter name for automations"
                      aria-label="Copy URL parameter name for automations"
                    >
                      {copiedParam ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </ScrollArea>
        </TabsContent>

        {/* Tab 2: Field Inspector */}
        <TabsContent value="field" className="flex-1 overflow-hidden p-0 m-0">
          <ScrollArea className="h-full px-4 py-3">
            <div className="space-y-5 pb-6">
              {/* Field Selector */}
              <div className="space-y-1.5">
                <Label className="text-xs font-normal">Active Form Field</Label>
                <Select
                  value={selectedFieldId || ''}
                  onValueChange={(val) => setSelectedFieldId(val || null)}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue placeholder="Choose a field..." />
                  </SelectTrigger>
                  <SelectContent>
                    {visibleFields.map((f) => (
                      <SelectItem key={f.id} value={f.id} className="text-xs">
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {activeField ? (
                <div className="space-y-4 rounded-lg border bg-muted/30 p-3.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 overflow-hidden">
                      {ActiveFieldIcon && <ActiveFieldIcon className="size-4 shrink-0 text-muted-foreground" />}
                      <span className="font-semibold text-sm truncate">{activeField.name}</span>
                    </div>
                    <Badge variant="secondary" className="text-[10px] uppercase font-mono">
                      {activeField.type}
                    </Badge>
                  </div>

                  <Separator />

                  {/* Field Properties */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-medium">Required Field</p>
                        <p className="text-[11px] text-muted-foreground">
                          Respondents must fill this field
                        </p>
                      </div>
                      <Switch
                        checked={Boolean(view.columnMeta[activeField.id]?.required)}
                        onCheckedChange={(checked) => {
                          view.updateColumnMeta([
                            {
                              fieldId: activeField.id,
                              columnMeta: { required: checked },
                            },
                          ]);
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-medium">Field Visibility</p>
                        <p className="text-[11px] text-muted-foreground">
                          Show or remove from form canvas
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs flex items-center gap-1 text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          view.updateColumnMeta([
                            {
                              fieldId: activeField.id,
                              columnMeta: { visible: false },
                            },
                          ]);
                          setSelectedFieldId(null);
                        }}
                      >
                        <EyeOff className="size-3.5" /> Remove
                      </Button>
                    </div>

                    <div className="space-y-1 pt-1">
                      <Label className="text-[11px] font-normal">Prefill Parameter Tag</Label>
                      <div className="flex items-center justify-between rounded bg-background px-2.5 py-1.5 border font-mono text-[11px]">
                        <span>prefill_{activeField.name}</span>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => {
                            if (typeof navigator !== 'undefined') {
                              navigator.clipboard.writeText(`prefill_${activeField.name}`);
                            }
                          }}
                        >
                          <Copy className="size-3" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                  <p>Click any field on the form canvas to inspect and customize it.</p>
                </div>
              )}
            </div>
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </div>
  );
};
