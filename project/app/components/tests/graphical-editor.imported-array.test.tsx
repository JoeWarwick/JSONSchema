import { describe, test } from 'node:test';
import { mock } from 'node:test';
import { assertDom, mockFunction } from '~/test/node-test-helpers';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

const actualReactFlow = await import('reactflow');
const ReactFlowMock = ({ children }: { children?: React.ReactNode }) =>
  React.createElement('div', { 'data-testid': 'reactflow' }, children);
const ReactFlowProviderMock = ({ children }: { children?: React.ReactNode }) =>
  React.createElement('div', null, children);
const { default: defaultReactFlow, ...namedExports } = actualReactFlow;
mock.module(import.meta.resolve('reactflow'), {
  defaultExport: defaultReactFlow,
  namedExports: {
    ...namedExports,
    ReactFlow: ReactFlowMock,
    ReactFlowProvider: ReactFlowProviderMock,
  },
});
const { GraphicalSchemaEditor } = await import('../graphical-schema-editor');


describe('GraphicalSchemaEditor imported array context menu', () => {
  test('shows Create Local Override for array whose items are $ref', () => {
    const schema = {
      type: 'object',
      properties: {
        contacts: {
          type: 'array',
          items: { $ref: 'https://example.com/user-profile.schema.json' }
        }
      }
    };
    const onChange = mockFunction();
    render(<GraphicalSchemaEditor schema={schema as any} onChange={onChange} />);

    const contactsNode = screen.getByText('contacts');
    fireEvent.contextMenu(contactsNode);

    const overrideItem = screen.getByRole('button', { name: 'Create Local Override' });
    assertDom(overrideItem, 'in-document', undefined, false);
    assertDom(overrideItem, 'enabled', undefined, false);
  });
});
