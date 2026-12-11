import { describe, it, expect } from 'vitest';
import {
  MultiLevelHierarchyTree,
  InterfaceCanvas,
  HierarchyLevel,
  InterfaceSchema,
} from './index';

describe('Milestone 7: Baserow Interface Designer Frontend (Unit)', () => {
  it('exports MultiLevelHierarchyTree and InterfaceCanvas components', () => {
    expect(MultiLevelHierarchyTree).toBeDefined();
    expect(InterfaceCanvas).toBeDefined();
  });

  it('validates multi-level hierarchy level schema configuration', () => {
    const levels: HierarchyLevel[] = [
      {
        level: 0,
        label: 'Program',
        tableId: 'tbl_program',
        primaryFieldName: 'ProgramName',
        badgeFields: ['Status', 'Owner'],
      },
      {
        level: 1,
        label: 'Project',
        tableId: 'tbl_project',
        primaryFieldName: 'ProjectTitle',
        badgeFields: ['Priority'],
        parentLinkFieldName: 'Program',
      },
      {
        level: 2,
        label: 'Task',
        tableId: 'tbl_task',
        primaryFieldName: 'TaskSummary',
        badgeFields: ['Assignee'],
        parentLinkFieldName: 'Project',
      },
    ];

    expect(levels).toHaveLength(3);
    expect(levels[0].label).toBe('Program');
    expect(levels[1].parentLinkFieldName).toBe('Program');
    expect(levels[2].parentLinkFieldName).toBe('Project');
  });

  it('structures multi-page interface canvas schema with diverse elements', () => {
    const sampleSchema: InterfaceSchema = {
      pages: [
        {
          id: 'p_overview',
          name: 'Overview',
          elements: [
            { id: 'el_head', type: 'heading', level: 1, title: 'Company Portfolio' },
            { id: 'el_stat', type: 'stat_card', title: 'Active Projects', value: 42, change: '+12%' },
            { id: 'el_btn', type: 'button', buttonText: 'Add New Task', actionType: 'open_form', tableId: 'tbl_task' },
          ],
        },
        {
          id: 'p_explorer',
          name: 'Hierarchy Explorer',
          elements: [
            {
              id: 'el_tree',
              type: 'multi_level_tree',
              title: 'Work Breakdown Structure',
              levels: [
                { level: 0, label: 'Initiative', tableId: 'tbl_init', primaryFieldName: 'Name', badgeFields: [] },
                { level: 1, label: 'Milestone', tableId: 'tbl_mile', primaryFieldName: 'Name', badgeFields: [], parentLinkFieldName: 'Initiative' },
              ],
            },
          ],
        },
      ],
      theme: {
        primaryColor: '#2563eb',
        backgroundColor: '#f8fafc',
      },
    };

    expect(sampleSchema.pages).toHaveLength(2);
    expect(sampleSchema.pages[0].elements).toHaveLength(3);
    expect(sampleSchema.pages[1].elements[0].type).toBe('multi_level_tree');
    expect(sampleSchema.theme?.primaryColor).toBe('#2563eb');
  });
});
