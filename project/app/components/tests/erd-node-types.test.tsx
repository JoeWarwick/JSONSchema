import { describe, it } from 'node:test';
import { assertDom } from '~/test/node-test-helpers';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from 'reactflow';
import { ErdTableNode } from '../erd-node-types';
import type { ErdTableNodeData } from '../../utils/erd-graph';

describe('ErdTableNode', () => {
  it('renders table columns, key markers, and navigation properties', () => {
    const data: ErdTableNodeData = {
      table: {
        id: 'Enrollment',
        name: 'Enrollment',
        clrName: 'Enrollment',
        columns: [
          { name: 'EnrollmentID', type: 'int', isNullable: false, isPrimaryKey: true, isForeignKey: false },
          { name: 'CourseID', type: 'int', isNullable: false, isPrimaryKey: false, isForeignKey: true, foreignKeyTarget: 'Course' },
        ],
        navigations: [{ name: 'Course', targetTable: 'Course', cardinality: 'one' }],
      },
    };
    render(<ReactFlowProvider><ErdTableNode data={data} /></ReactFlowProvider>);
    assertDom(screen.getByRole('region', { name: 'Table Enrollment' }), 'in-document', undefined, false);
    assertDom(screen.getByText('EnrollmentID'), 'in-document', undefined, false);
    assertDom(screen.getByText('CourseID'), 'in-document', undefined, false);
    assertDom(screen.getByText('Course', { selector: 'div' }), 'in-document', undefined, false);
    assertDom(screen.getByLabelText('key'), 'in-document', undefined, false);
    assertDom(screen.getByLabelText('fk'), 'in-document', undefined, false);
  });
});
