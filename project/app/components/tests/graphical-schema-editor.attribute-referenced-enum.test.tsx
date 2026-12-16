import { describe, it } from 'node:test';
import { assertDom } from '~/test/node-test-helpers';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { GraphicalSchemaEditor } from '../graphical-schema-editor';
import { expandAllGraphNodes } from '../test-fixtures/expand-all-nodes';

// Covers `xs:attribute type="typesType"` referencing a NAMED simpleType (by name, not an inline
// anonymous simpleType) that itself has enumerations — the attribute's RHS editor should show
// those enumeration values read-only (they belong to the shared `typesType` definition, not the
// attribute), distinct from the fully-editable inline attribute simpleType feature.
describe('GraphicalSchemaEditor - XML attribute referencing a named enum simpleType by type=', () => {
  function buildSchema() {
    return {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'fieldType' },
            'xs:attribute': [
              { '@attributes': { name: 'name', type: 'xs:string', use: 'required' } },
              { '@attributes': { name: 'type', type: 'typesType', use: 'required' } },
            ],
          },
        ],
        'xs:element': [{ '@attributes': { name: 'Field', type: 'fieldType' } }],
        'xs:simpleType': [
          {
            '@attributes': { name: 'typesType' },
            'xs:restriction': {
              '@attributes': { base: 'xs:string' },
              'xs:enumeration': [
                { '@attributes': { value: 'bool' } },
                { '@attributes': { value: 'int32' } },
                { '@attributes': { value: 'string' } },
              ],
            },
          },
        ],
      },
    } as any;
  }

  it('shows referenced enumeration values read-only on the "type" attribute of Field', async () => {
    render(<GraphicalSchemaEditor schema={buildSchema()} schemaLanguage="xml" onChange={() => {}} />);
    await expandAllGraphNodes();

    const typeAttributeNodes = await screen.findAllByText('type');
    fireEvent.click(typeAttributeNodes[typeAttributeNodes.length - 1]);

    assertDom(await screen.findByText('Attribute Editor'), 'in-document', undefined, false);
    assertDom(await screen.findByLabelText('Attribute Type'), 'value', 'typesType', false);

    assertDom(await screen.findByLabelText('Referenced enumeration value 1'), 'text-content', 'bool', false);
    assertDom(await screen.findByLabelText('Referenced enumeration value 2'), 'text-content', 'int32', false);
    assertDom(await screen.findByLabelText('Referenced enumeration value 3'), 'text-content', 'string', false);

    // Read-only: no editable inputs or add/remove/reorder controls for these values.
    assertDom(screen.queryByLabelText('SimpleType enumeration value 1'), 'in-document', undefined, true);
    assertDom(screen.queryByLabelText('SimpleType enumeration new value'), 'in-document', undefined, true);
  });

  it('does not show any referenced enumeration UI for a plain xs:string attribute', async () => {
    render(<GraphicalSchemaEditor schema={buildSchema()} schemaLanguage="xml" onChange={() => {}} />);
    await expandAllGraphNodes();

    const nameAttributeNodes = await screen.findAllByText('name');
    fireEvent.click(nameAttributeNodes[0]);
    assertDom(await screen.findByText('Attribute Editor'), 'in-document', undefined, false);
    assertDom(screen.queryByText(/Enumeration values/), 'in-document', undefined, true);
  });
});
