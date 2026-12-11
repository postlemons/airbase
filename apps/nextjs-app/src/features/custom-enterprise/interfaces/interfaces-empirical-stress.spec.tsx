import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import {
  MultiLevelHierarchyTree,
  HierarchyLevel,
} from './index';

describe('Empirical Stress: MultiLevelHierarchyTree Touch Target Dimensions (WCAG 2.5.5)', () => {
  const levels: HierarchyLevel[] = [
    {
      level: 0,
      label: 'Division',
      tableId: 'tbl_div',
      primaryFieldName: 'DivName',
      badgeFields: ['Code'],
    },
    {
      level: 1,
      label: 'Department',
      tableId: 'tbl_dept',
      primaryFieldName: 'DeptName',
      badgeFields: [],
      parentLinkFieldName: 'Division',
    },
  ];

  const mockFetcher = vi.fn().mockResolvedValue([
    { id: 'rec_1', name: 'Operations', fields: { DivName: 'Operations', Code: 'OPS' } },
  ]);

  it('guarantees expand/collapse node toggle meets WCAG 2.5.5 minimum 44x44px target', async () => {
    render(
      <MultiLevelHierarchyTree
        title="Corporate Structure"
        levels={levels}
        onSelectRecord={vi.fn()}
        onOpenInlineForm={vi.fn()}
        initialRecordsFetcher={mockFetcher}
      />
    );

    const recordItem = await screen.findByText('Operations');
    expect(recordItem).toBeDefined();

    const expandToggle = screen.getByLabelText('Expand node');
    // Assert exact tailwind classes guaranteeing >= 44x44px CSS bounding box
    expect(expandToggle.className).toContain('min-h-[44px]');
    expect(expandToggle.className).toContain('min-w-[44px]');
    // Assert accessible focus-visible rings for WCAG 2.4.7 focus indicator
    expect(expandToggle.className).toContain('focus-visible:ring-2');
    expect(expandToggle.className).toContain('focus-visible:ring-ring');
    expect(expandToggle.className).toContain('focus-visible:outline-none');
  });

  it('toggles aria-label state while maintaining 44x44px dimensions on click', async () => {
    render(
      <MultiLevelHierarchyTree
        title="Corporate Structure"
        levels={levels}
        onSelectRecord={vi.fn()}
        onOpenInlineForm={vi.fn()}
        initialRecordsFetcher={mockFetcher}
      />
    );

    const expandToggle = await screen.findByLabelText('Expand node');
    expect(expandToggle.className).toContain('min-h-[44px]');
    expect(expandToggle.className).toContain('min-w-[44px]');

    // Click to expand
    fireEvent.click(expandToggle);

    const collapseToggle = await screen.findByLabelText('Collapse node');
    expect(collapseToggle.className).toContain('min-h-[44px]');
    expect(collapseToggle.className).toContain('min-w-[44px]');
  });

  it('ensures all interactive buttons in MultiLevelHierarchyTree have focus-visible rings', async () => {
    render(
      <MultiLevelHierarchyTree
        title="Corporate Structure"
        levels={levels}
        onSelectRecord={vi.fn()}
        onOpenInlineForm={vi.fn()}
        initialRecordsFetcher={mockFetcher}
      />
    );

    await screen.findByText('Operations');

    const buttons = screen.getAllByRole('button');
    for (const btn of buttons) {
      expect(btn.className).toContain('focus-visible:ring-2');
      expect(btn.className).toContain('focus-visible:outline-none');
    }
  });
});
