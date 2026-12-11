import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React, { useState } from 'react';
import {
  InterfaceCanvas,
  HierarchyLevel,
  InterfaceSchema,
} from './index';

const { capturedProps } = vi.hoisted(() => {
  return { capturedProps: [] as any[] };
});

vi.mock('./MultiLevelHierarchyTree', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    MultiLevelHierarchyTree: (props: any) => {
      capturedProps.push(props);
      return <div data-testid="mocked-tree">{props.title}</div>;
    },
  };
});

describe('Empirical Stress: InterfaceCanvas Memoization Stability & Referential Equality', () => {
  beforeEach(() => {
    capturedProps.length = 0;
  });

  it('does NOT pass new array or function literals when levels or onSelectRecord are omitted', () => {
    const schema: InterfaceSchema = {
      pages: [
        {
          id: 'page_wbs',
          name: 'WBS',
          elements: [
            {
              id: 'el_wbs',
              type: 'multi_level_tree',
              title: 'WBS Tree',
              // el.levels is intentionally omitted to verify EMPTY_LEVELS fallback
            },
          ],
        },
      ],
    };

    let triggerReRender: () => void = () => {};
    const Harness: React.FC = () => {
      const [, setCount] = useState(0);
      triggerReRender = () => setCount((c) => c + 1);

      return (
        <InterfaceCanvas
          interfaceId="int_1"
          title="Project Dashboard"
          slug="dashboard"
          isPublished={true}
          draftSchema={schema}
          publishedSchema={schema}
          mode="edit"
          // onSelectRecord is intentionally omitted to verify NOOP_RECORD_SELECT fallback
        />
      );
    };

    render(<Harness />);

    expect(capturedProps.length).toBe(1);
    const firstProps = capturedProps[0];

    // 1. Re-render via parent state change
    act(() => {
      triggerReRender();
    });
    expect(capturedProps.length).toBe(2);
    const secondProps = capturedProps[1];

    // 2. Re-render via mode toggle button inside InterfaceCanvas
    const previewBtn = screen.getByRole('button', { name: 'Preview' });
    act(() => {
      fireEvent.click(previewBtn);
    });
    expect(capturedProps.length).toBe(3);
    const thirdProps = capturedProps[2];

    // EMPIRICAL ASSERTIONS: Referential identity must be strictly preserved
    // levels must NOT be a newly created array []
    expect(secondProps.levels).toBe(firstProps.levels);
    expect(thirdProps.levels).toBe(firstProps.levels);

    // onSelectRecord must NOT be a newly created () => {}
    expect(secondProps.onSelectRecord).toBe(firstProps.onSelectRecord);
    expect(thirdProps.onSelectRecord).toBe(firstProps.onSelectRecord);

    // onOpenInlineForm must be memoized via useCallback
    expect(secondProps.onOpenInlineForm).toBe(firstProps.onOpenInlineForm);
    expect(thirdProps.onOpenInlineForm).toBe(firstProps.onOpenInlineForm);
  });

  it('preserves referential identity when levels is explicitly provided', () => {
    const explicitLevels: HierarchyLevel[] = [
      { level: 0, label: 'L0', tableId: 't0', primaryFieldName: 'f0', badgeFields: [] },
    ];

    const schemaWithLevels: InterfaceSchema = {
      pages: [
        {
          id: 'page_1',
          name: 'Page 1',
          elements: [
            {
              id: 'el_tree_explicit',
              type: 'multi_level_tree',
              title: 'Explicit Tree',
              levels: explicitLevels,
            },
          ],
        },
      ],
    };

    let triggerParentRender: () => void = () => {};
    const Harness: React.FC = () => {
      const [, setTick] = useState(0);
      triggerParentRender = () => setTick((t) => t + 1);

      return (
        <InterfaceCanvas
          interfaceId="int_2"
          title="Canvas"
          slug="canvas"
          isPublished={true}
          draftSchema={schemaWithLevels}
          publishedSchema={schemaWithLevels}
        />
      );
    };

    render(<Harness />);
    expect(capturedProps.length).toBe(1);

    act(() => {
      triggerParentRender();
    });
    expect(capturedProps.length).toBe(2);

    // Verify the provided levels array is passed directly without wrapping or recreation
    expect(capturedProps[0].levels).toBe(explicitLevels);
    expect(capturedProps[1].levels).toBe(explicitLevels);
    expect(capturedProps[1].onOpenInlineForm).toBe(capturedProps[0].onOpenInlineForm);
  });
});
