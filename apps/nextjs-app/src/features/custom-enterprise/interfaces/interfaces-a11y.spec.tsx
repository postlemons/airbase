import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import {
  MultiLevelHierarchyTree,
  InterfaceCanvas,
  HierarchyLevel,
  InterfaceSchema,
} from './index';

describe('Interfaces A11y, Touch Targets & Memoization (Unit)', () => {
  const levels: HierarchyLevel[] = [
    {
      level: 0,
      label: 'Department',
      tableId: 'tbl_dept',
      primaryFieldName: 'DeptName',
      badgeFields: ['Code'],
    },
    {
      level: 1,
      label: 'Team',
      tableId: 'tbl_team',
      primaryFieldName: 'TeamName',
      badgeFields: [],
      parentLinkFieldName: 'Department',
    },
  ];

  const mockFetcher = vi.fn().mockResolvedValue([
    { id: 'rec_d1', name: 'Engineering', fields: { DeptName: 'Engineering', Code: 'ENG' } },
  ]);

  it('ensures node expand button satisfies WCAG 2.5.5 minimum 44x44px touch target', async () => {
    render(
      <MultiLevelHierarchyTree
        title="Organization Chart"
        levels={levels}
        onSelectRecord={vi.fn()}
        onOpenInlineForm={vi.fn()}
        initialRecordsFetcher={mockFetcher}
      />
    );

    // Wait for records to render
    const recordBtn = await screen.findByText('Engineering');
    expect(recordBtn).toBeDefined();

    const expandBtn = screen.getByLabelText('Expand node');
    expect(expandBtn.className).toContain('min-h-[44px]');
    expect(expandBtn.className).toContain('min-w-[44px]');
    expect(expandBtn.className).toContain('focus-visible:ring-2');
    expect(expandBtn.className).toContain('focus-visible:ring-ring');
  });

  it('provides accessible modal dialog attributes and focus-visible rings in InterfaceCanvas', () => {
    const schema: InterfaceSchema = {
      pages: [
        {
          id: 'p_1',
          name: 'Main',
          elements: [
            {
              id: 'btn_1',
              type: 'button',
              title: 'Open Modal',
              actionType: 'open_form',
              tableId: 'tbl_dept',
            },
          ],
        },
      ],
    };

    render(
      <InterfaceCanvas
        interfaceId="int_1"
        title="Dashboard"
        slug="dashboard"
        isPublished={true}
        draftSchema={schema}
        publishedSchema={schema}
        mode="edit"
      />
    );

    const actionButton = screen.getByRole('button', { name: 'Open Modal' });
    expect(actionButton.className).toContain('focus-visible:ring-2');

    // Click to open inline form modal
    fireEvent.click(actionButton);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeDefined();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('inline-form-title');

    const closeBtn = screen.getByRole('button', { name: 'Close' });
    expect(closeBtn).toBeDefined();
    expect(closeBtn.className).toContain('focus-visible:ring-2');
  });
});
