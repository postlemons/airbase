import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { FieldType } from '@teable/core';
import { FormCellEditor } from '@/features/app/blocks/view/form/components/FormCellEditor';

vi.mock('next/router', () => ({
  useRouter: () => ({
    query: {},
  }),
}));

describe('FormCellEditor Subtype Whitelist (Unit)', () => {
  it('routes computed duration fields to SpecializedFieldRenderer (DurationRenderer)', () => {
    const mockDurationField: any = {
      id: 'fld_duration',
      type: FieldType.Number,
      isComputed: true,
      options: {
        subtype: 'duration',
      },
    };

    const { container } = render(
      <FormCellEditor
        field={mockDurationField}
        cellValue={3725}
      />
    );

    // 3725 seconds = 01:02:05
    expect(container.textContent).toContain('01:02:05');
  });

  it('routes readOnly progress fields to SpecializedFieldRenderer', () => {
    const mockProgressField: any = {
      id: 'fld_progress',
      type: FieldType.Number,
      isComputed: false,
      options: {
        subtype: 'progress',
        readOnly: true,
      },
    };

    const { container } = render(
      <FormCellEditor
        field={mockProgressField}
        cellValue={75}
      />
    );

    expect(container.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(container.textContent).toContain('75%');
  });
});
