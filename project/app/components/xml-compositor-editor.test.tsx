import { describe, test } from 'node:test';
import { assertCalledWith, assertDom, assertEqual, each, mockFunction } from '~/test/node-test-helpers';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { XmlCompositorEditor } from './xml-compositor-editor';
import { XmlNodeRhsEditor } from './xml-instance-rhs-editors';
import type { XmlNodeRhsEditorProps } from './types';

each(describe, [
  ['graph', XmlCompositorEditor],
  ['form', XmlNodeRhsEditor],
] as const)('%s particle editor', (_surface, Editor) => {
  each(test, ['sequence', 'choice', 'all'])('%s occurrence fields share a row and retain edits', kind => {
    const node: NonNullable<XmlNodeRhsEditorProps['node']> = {
      id: kind,
      position: { x: 0, y: 0 },
      data: { xmlNodeKind: kind, xmlMinOccurs: '0', xmlMaxOccurs: 'unbounded' },
    };
    const onChange = mockFunction();
    render(<Editor node={node} onChange={onChange} />);
    const min = screen.getByRole('textbox', { name: 'minOccurs' });
    const max = screen.getByRole('textbox', { name: 'maxOccurs' });
    const row = min.parentElement!.parentElement!;
    assertEqual(max.parentElement!.parentElement, row, false, false);
    assertDom(row, 'attribute', ['data-field-group', 'occurrence'], false);
    assertDom(min, 'value', '0', false);
    assertDom(max, 'value', 'unbounded', false);
    fireEvent.change(min, { target: { value: '1' } });
    fireEvent.blur(min);
    assertCalledWith(onChange, [{ id: kind, xmlMinOccurs: '1' }], false, -1);
    fireEvent.change(max, { target: { value: '5' } });
    fireEvent.blur(max);
    assertCalledWith(onChange, [{ id: kind, xmlMaxOccurs: '5' }], false, -1);
  });
});
