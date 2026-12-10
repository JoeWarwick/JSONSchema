import { describe, it } from 'node:test';
import { assertComparison, assertDom } from '~/test/node-test-helpers';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { GraphicalSchemaEditor } from '../graphical-schema-editor';
import { parseMarkup } from '../../utils/markup';
import { expandAllGraphNodes } from '../test-fixtures/expand-all-nodes';

describe('GraphicalSchemaEditor - xs:attributeGroup', () => {
  it('renders a top-level attributeGroup with its own attributes', async () => {
    const xsd = `<?xml version="1.0"?>
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:attributeGroup name="default-specifier">
          <xs:attribute name="default-value" type="xs:string" use="optional"/>
          <xs:attribute name="default-kind" type="xs:string"/>
        </xs:attributeGroup>
      </xs:schema>`;
    const parsed = parseMarkup(xsd, 'xml');

    render(<GraphicalSchemaEditor schema={parsed as any} schemaLanguage="xml" />);
    await expandAllGraphNodes();

    assertDom(await screen.findByText('default-specifier'), 'in-document', undefined, false);
    assertDom(await screen.findByText('default-value'), 'in-document', undefined, false);
    assertDom(await screen.findByText('default-kind'), 'in-document', undefined, false);
  });

  it('expands a nested xs:attributeGroup ref inside a complexType as read-only attribute nodes', async () => {
    const xsd = `<?xml version="1.0"?>
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:complexType name="fieldType">
          <xs:attribute name="name" type="xs:string" use="required"/>
          <xs:attributeGroup ref="default-specifier"/>
        </xs:complexType>
        <xs:attributeGroup name="default-specifier">
          <xs:attribute name="default-value" type="xs:string" use="optional"/>
          <xs:attribute name="cstype-name" type="xs:string" default="MetaData"/>
        </xs:attributeGroup>
        <xs:element name="Root" type="fieldType"/>
      </xs:schema>`;
    const parsed = parseMarkup(xsd, 'xml');

    render(<GraphicalSchemaEditor schema={parsed as any} schemaLanguage="xml" />);
    await expandAllGraphNodes();

    // fieldType's own attribute renders normally.
    assertComparison((await screen.findAllByText('name')).length, 0, '>', false);

    // The referenced attributeGroup's attributes are pulled into the graph...
    assertComparison((await screen.findAllByText('default-value')).length, 0, '>', false);
    assertComparison((await screen.findAllByText('cstype-name')).length, 0, '>', false);

    // ...and each is flagged as a read-only reference (Ref badge).
    assertComparison((await screen.findAllByText('Ref')).length, 0, '>', false);
  });
});
