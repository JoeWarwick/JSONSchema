import { describe, it } from 'node:test';
import { assertCalledWith, assertDom, assertEqual, mockFunction, objectContaining } from '~/test/node-test-helpers';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { NodePropertyEditor } from '../NodePropertyEditor';

describe('NodePropertyEditor additionalProperties mode', () => {
  const makeNode = (data: Record<string, unknown>) => ({
    id: '1.test',
    type: 'property',
    position: { x: 0, y: 0 },
    data,
  } as any);

  it('defaults to schema mode for object nodes with additionalProperties schema object', () => {
    render(
      <NodePropertyEditor
        node={makeNode({
          label: 'env',
          type: 'object',
          additionalProperties: { type: 'string' },
        })}
        onChange={() => {}}
      />
    );

    assertDom(screen.getByRole('combobox', { name: 'additionalProperties' }), 'value', 'schema', false);
  });

  it('defaults to false mode for synthetic additionalProperties nodes without explicit value', () => {
    render(
      <NodePropertyEditor
        node={makeNode({
          label: 'additionalProperties',
          type: 'object',
          isAdditionalProperties: true,
        })}
        onChange={() => {}}
      />
    );

    assertDom(screen.getByRole('combobox', { name: 'additionalProperties' }), 'value', 'false', false);
  });

  it('uses schema mode for synthetic additionalProperties nodes with explicit schema object', () => {
    render(
      <NodePropertyEditor
        node={makeNode({
          label: 'additionalProperties',
          type: 'object',
          isAdditionalProperties: true,
          additionalProperties: { type: 'string' },
        })}
        onChange={() => {}}
      />
    );

    assertDom(screen.getByRole('combobox', { name: 'additionalProperties' }), 'value', 'schema', false);
  });

  it('defaults to schema mode for variant object nodes with variantSchema.additionalProperties object', () => {
    render(
      <NodePropertyEditor
        node={makeNode({
          label: 'Object',
          type: 'object',
          variantSchema: {
            type: 'object',
            additionalProperties: { type: 'string' },
          },
        })}
        onChange={() => {}}
      />
    );

    assertDom(screen.getByRole('combobox', { name: 'additionalProperties' }), 'value', 'schema', false);
  });

  it('emits false, true and schema values from the 3-way selector', () => {
    const onChange = mockFunction();
    render(
      <NodePropertyEditor
        node={makeNode({
          label: 'env',
          type: 'object',
          additionalProperties: { type: 'string' },
        })}
        onChange={onChange}
      />
    );

    const modeSelect = screen.getByRole('combobox', { name: 'additionalProperties' });
    fireEvent.change(modeSelect, { target: { value: 'false' } });
    fireEvent.change(modeSelect, { target: { value: 'true' } });
    fireEvent.change(modeSelect, { target: { value: 'schema' } });

    assertCalledWith(onChange, [objectContaining({ additionalProperties: false })], false, 1 - 1);
    assertCalledWith(onChange, [objectContaining({ additionalProperties: true })], false, 2 - 1);
    assertCalledWith(onChange, [objectContaining({ additionalProperties: { type: 'string' } })], false, 3 - 1);
  });

  it('restores remembered non-default schema when Schema is reselected', () => {
    const onChange = mockFunction();
    render(
      <NodePropertyEditor
        node={makeNode({
          label: 'env',
          type: 'object',
          additionalProperties: { type: 'string' },
        })}
        onChange={onChange}
      />
    );

    const modeSelect = screen.getByRole('combobox', { name: 'additionalProperties' });
    fireEvent.change(modeSelect, { target: { value: 'false' } });
    fireEvent.change(modeSelect, { target: { value: 'schema' } });

    assertCalledWith(onChange, [objectContaining({ additionalProperties: false })], false, 1 - 1);
    assertCalledWith(onChange, [objectContaining({ additionalProperties: { type: 'string' } })], false, 2 - 1);
  });
});

describe('NodePropertyEditor min/max properties facets', () => {
  const makeNode = (data: Record<string, unknown>) => ({
    id: '1.test',
    type: 'property',
    position: { x: 0, y: 0 },
    data,
  } as any);

  it('shows Min/Max Properties facet actions for object type only', () => {
    const { unmount } = render(
      <NodePropertyEditor
        node={makeNode({
          label: 'obj',
          type: 'object',
        })}
        onChange={() => {}}
      />
    );

    assertDom(screen.getByRole('button', { name: '+ Min Properties' }), 'in-document', undefined, false);
    assertDom(screen.getByRole('button', { name: '+ Max Properties' }), 'in-document', undefined, false);

    unmount();
    render(
      <NodePropertyEditor
        node={makeNode({
          label: 'str',
          type: 'string',
        })}
        onChange={() => {}}
      />
    );

    assertEqual(screen.queryByRole('button', { name: '+ Min Properties' }), null, false, false);
    assertEqual(screen.queryByRole('button', { name: '+ Max Properties' }), null, false, false);
  });

  it('emits minProperties and maxProperties when facet actions are used', () => {
    const onChange = mockFunction();
    render(
      <NodePropertyEditor
        node={makeNode({
          label: 'obj',
          type: 'object',
        })}
        onChange={onChange}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '+ Min Properties' }));
    fireEvent.click(screen.getByRole('button', { name: '+ Max Properties' }));

    assertCalledWith(onChange, [objectContaining({ minProperties: 0 })], false, 1 - 1);
    assertCalledWith(onChange, [objectContaining({ maxProperties: 0 })], false, 2 - 1);
  });

  it('refreshes maxProperties input when selected node data updates with same id', () => {
    const onChange = mockFunction();
    const { rerender } = render(
      <NodePropertyEditor
        node={makeNode({
          label: 'jobs',
          type: 'object',
          minProperties: 1,
        })}
        onChange={onChange}
      />
    );

    assertDom(screen.getByRole('button', { name: '+ Max Properties' }), 'in-document', undefined, false);

    rerender(
      <NodePropertyEditor
        node={makeNode({
          label: 'jobs',
          type: 'object',
          minProperties: 1,
          maxProperties: 1,
        })}
        onChange={onChange}
      />
    );

    assertDom(screen.getByRole('spinbutton', { name: 'Max Properties' }), 'value', 1, false);
  });

  it('can transition from no node to a selected node without error', () => {
    const onChange = mockFunction();
    const { rerender } = render(<NodePropertyEditor node={null} onChange={onChange} />);

    assertDom(screen.getByText('Select a node to edit its properties.'), 'in-document', undefined, false);

    rerender(
      <NodePropertyEditor
        node={makeNode({
          label: 'obj',
          type: 'object',
        })}
        onChange={onChange}
      />
    );

    assertDom(screen.getByRole('button', { name: '+ Min Properties' }), 'in-document', undefined, false);
  });
});
