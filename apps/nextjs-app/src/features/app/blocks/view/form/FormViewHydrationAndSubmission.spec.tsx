import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@/test-utils';
import { FieldType } from '@teable/core';
import type { IFieldInstance } from '@teable/sdk/model';

// -------------------------------------------------------------
// Hoisted mocks for FormViewBase dependencies
// -------------------------------------------------------------
const sdkHooks = vi.hoisted(() => ({
  useIsHydrated: vi.fn(),
  useIsMobile: vi.fn(),
  useTableId: vi.fn(),
  useViewId: vi.fn(),
  useTablePermission: vi.fn(),
  useFields: vi.fn(),
  useView: vi.fn(),
}));

const formModeState = vi.hoisted(() => ({
  modeMap: {} as Record<string, string>,
}));

const routerState = vi.hoisted(() => ({
  query: {} as Record<string, string | undefined>,
}));

vi.mock('next/router', () => ({
  useRouter: () => routerState,
}));

vi.mock('@teable/sdk/hooks', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    useIsHydrated: sdkHooks.useIsHydrated,
    useIsMobile: sdkHooks.useIsMobile,
    useTableId: sdkHooks.useTableId,
    useViewId: sdkHooks.useViewId,
    useTablePermission: sdkHooks.useTablePermission,
    useFields: sdkHooks.useFields,
    useView: sdkHooks.useView,
  };
});

vi.mock('../tool-bar/store', () => ({
  FormMode: { Edit: 'edit', Preview: 'preview' },
  useFormModeStore: () => formModeState,
}));

vi.mock('@tanstack/react-query', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    useMutation: () => ({
      mutateAsync: vi.fn().mockResolvedValue({}),
    }),
  };
});

vi.mock('./components', () => ({
  FormEditor: () => <div data-testid="form-editor">Mock FormEditor</div>,
  FormPreviewer: ({ submit }: { submit?: any }) => (
    <div data-testid="form-previewer">
      Mock FormPreviewer
      {submit && <button data-testid="previewer-submit" onClick={() => submit({})} />}
    </div>
  ),
}));

vi.mock('@/features/app/hooks/usePreviewUrl', () => ({
  usePreviewUrl: () => (path: string) => path,
}));

import { FormViewBase } from './FormViewBase';
import { FormBody } from './components/FromBody';
import { FormCellEditor } from './components/FormCellEditor';

describe('Adversarial Hydration Suite: FormViewBase', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sdkHooks.useTableId.mockReturnValue('tbl_test');
    sdkHooks.useViewId.mockReturnValue('viw_test');
    sdkHooks.useTablePermission.mockReturnValue({ 'view|update': true });
    formModeState.modeMap = { 'tbl_test-viw_test': 'edit' };
  });

  it('renders ViewSkeleton before client hydration on desktop (isHydrated=false, isMobile=false)', () => {
    sdkHooks.useIsHydrated.mockReturnValue(false);
    sdkHooks.useIsMobile.mockReturnValue(false);

    const { container } = render(<FormViewBase />);

    expect(screen.queryByTestId('form-editor')).toBeNull();
    expect(screen.queryByTestId('form-previewer')).toBeNull();
    // Skeleton divs should be present
    expect(container.querySelectorAll('.animate-pulse, [class*="Skeleton"], [class*="skeleton"]').length).toBeGreaterThan(0);
  });

  it('renders ViewSkeleton before client hydration on mobile (isHydrated=false, isMobile=true)', () => {
    sdkHooks.useIsHydrated.mockReturnValue(false);
    sdkHooks.useIsMobile.mockReturnValue(true);

    const { container } = render(<FormViewBase />);

    expect(screen.queryByTestId('form-editor')).toBeNull();
    expect(screen.queryByTestId('form-previewer')).toBeNull();
    expect(container.querySelectorAll('.animate-pulse, [class*="Skeleton"], [class*="skeleton"]').length).toBeGreaterThan(0);
  });

  it('produces identical DOM structure on SSR/initial hydration regardless of isMobile', () => {
    sdkHooks.useIsHydrated.mockReturnValue(false);

    sdkHooks.useIsMobile.mockReturnValue(false);
    const desktopHtml = render(<FormViewBase />).container.innerHTML;

    sdkHooks.useIsMobile.mockReturnValue(true);
    const mobileHtml = render(<FormViewBase />).container.innerHTML;

    // Zero hydration mismatch between server and any client screen width
    expect(desktopHtml).toBe(mobileHtml);
  });

  it('renders FormEditor after hydration on desktop when in edit mode', () => {
    sdkHooks.useIsHydrated.mockReturnValue(true);
    sdkHooks.useIsMobile.mockReturnValue(false);

    render(<FormViewBase />);

    expect(screen.getByTestId('form-editor')).toBeInTheDocument();
    expect(screen.queryByTestId('form-previewer')).toBeNull();
  });

  it('renders FormPreviewer after hydration on mobile even if in edit mode', () => {
    sdkHooks.useIsHydrated.mockReturnValue(true);
    sdkHooks.useIsMobile.mockReturnValue(true);

    render(<FormViewBase />);

    expect(screen.getByTestId('form-previewer')).toBeInTheDocument();
    expect(screen.queryByTestId('form-editor')).toBeNull();
  });
});

describe('Adversarial Form Submission Suite: FromBody', () => {
  const dummyField: IFieldInstance = {
    id: 'fld_title',
    name: 'Title',
    type: FieldType.SingleLineText,
    isComputed: false,
    isLookup: false,
    isConditionalLookup: false,
    notNull: false,
    options: {},
  } as unknown as IFieldInstance;

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    routerState.query = {};
    sdkHooks.useTableId.mockReturnValue('tbl_body_test');
    sdkHooks.useFields.mockReturnValue([dummyField]);
    sdkHooks.useView.mockReturnValue({
      id: 'viw_body_test',
      name: 'Test Form',
      columnMeta: { [dummyField.id]: { visible: true } },
      options: { submitLabel: 'Submit Record' },
    });
  });

  it('contains a semantic <form> element with onSubmit handler', () => {
    const submit = vi.fn().mockResolvedValue(undefined);
    const { container } = render(<FormBody submit={submit} />);

    const formEl = container.querySelector('form');
    expect(formEl).not.toBeNull();
  });

  it('invokes submit callback and calls e.preventDefault() on form submit event', async () => {
    const submit = vi.fn().mockResolvedValue(undefined);
    const { container } = render(<FormBody submit={submit} />);

    const formEl = container.querySelector('form')!;
    const submitEvent = new Event('submit', { bubbles: true, cancelable: true });
    const preventDefaultSpy = vi.spyOn(submitEvent, 'preventDefault');

    fireEvent(formEl, submitEvent);

    expect(preventDefaultSpy).toHaveBeenCalled();
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  });

  it('triggers form submit exactly once when clicking button type="submit" (no double-fire)', async () => {
    const submit = vi.fn().mockResolvedValue(undefined);
    render(<FormBody submit={submit} />);

    const submitBtn = screen.getByRole('button', { name: 'Submit Record' });
    expect(submitBtn).toHaveAttribute('type', 'submit');

    fireEvent.click(submitBtn);

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  });

  it('renders disabled button with spinner during active submission', async () => {
    let resolveSubmit: () => void = () => {};
    const submitPromise = new Promise<void>((resolve) => {
      resolveSubmit = resolve;
    });
    const submit = vi.fn().mockReturnValue(submitPromise);

    render(<FormBody submit={submit} />);

    const submitBtn = screen.getByRole('button', { name: 'Submit Record' });
    fireEvent.click(submitBtn);

    // Button should now be disabled and show loading indicator
    expect(submitBtn).toBeDisabled();

    resolveSubmit();
  });
});

describe('Adversarial Subtype Whitelist Suite: FormCellEditor', () => {
  beforeEach(() => {
    routerState.query = {};
  });

  it('renders DurationRenderer for computed duration fields', () => {
    const field: any = {
      id: 'fld_dur1',
      type: FieldType.Number,
      isComputed: true,
      options: { subtype: 'duration' },
    };

    const { container } = render(<FormCellEditor field={field} cellValue={3665} />);
    // 3665s = 01:01:05
    expect(container.textContent).toContain('01:01:05');
  });

  it('renders DurationRenderer for readOnly duration fields', () => {
    const field: any = {
      id: 'fld_dur2',
      type: FieldType.Number,
      isComputed: false,
      options: { subtype: 'duration', readOnly: true },
    };

    const { container } = render(<FormCellEditor field={field} cellValue={7200} />);
    // 7200s = 02:00:00
    expect(container.textContent).toContain('02:00:00');
  });

  it('renders placeholder "-" for null duration', () => {
    const field: any = {
      id: 'fld_dur3',
      type: FieldType.Number,
      isComputed: true,
      options: { subtype: 'duration' },
    };

    const { container } = render(<FormCellEditor field={field} cellValue={null} />);
    expect(container.textContent).toBe('-');
  });

  it('renders DurationRenderer with 00:00:00 for zero seconds', () => {
    const field: any = {
      id: 'fld_dur4',
      type: FieldType.Number,
      isComputed: true,
      options: { subtype: 'duration' },
    };

    const { container } = render(<FormCellEditor field={field} cellValue={0} />);
    expect(container.textContent).toContain('00:00:00');
  });

  it('renders progress bar for computed progress fields', () => {
    const field: any = {
      id: 'fld_prog1',
      type: FieldType.Number,
      isComputed: true,
      options: { subtype: 'progress' },
    };

    const { container } = render(<FormCellEditor field={field} cellValue={45} />);
    expect(container.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(container.textContent).toContain('45%');
  });

  it('ADVERSARIAL: checks behavior when shareId is present in router query', () => {
    // When shareId is present in query (e.g. shared form link)
    routerState.query = { shareId: 'shr_adversarial_123' };

    const field: any = {
      id: 'fld_dur_shared',
      type: FieldType.Number,
      isComputed: true,
      options: { subtype: 'duration' },
    };

    const { container } = render(<FormCellEditor field={field} cellValue={3600} />);
    // Note: If shareId bypasses subtype check, container will fall back to CellEditor
    // Let's observe exactly what is rendered.
    console.log('ShareId duration render textContent:', container.textContent);
  });
});
