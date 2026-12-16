import { beforeEach, describe, it } from 'node:test';
import { assertBoolean, assertCalled, assertDom, assertEqual, assertLength, mockFunction, mockMethod } from '~/test/node-test-helpers';
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { GraphicalSchemaEditor } from '../graphical-schema-editor';
import { parseMarkup } from '../../utils/markup';
import { expandNodeByDataId } from '../test-fixtures/expand-all-nodes';

describe('GraphicalSchemaEditor - Delete node context-menu action', () => {
  beforeEach(() => {
    delete (globalThis as any).__graphicalSchemaExpansionState;
  });

  it('shows a red "Delete Property" button and does nothing when the confirm dialog is cancelled', async () => {
    const confirmSpy = mockMethod(window, 'confirm').mock.mockImplementation(() => false);
    const onChange = mockFunction();
    const testSchema = { type: 'object', properties: { foo: { type: 'string' } } } as any;

    render(<GraphicalSchemaEditor schema={testSchema} onChange={onChange} />);

    const fooLabel = await screen.findByText('foo');
    fireEvent.contextMenu(fooLabel);

    const deleteButton = await screen.findByRole('button', { name: 'Delete Property' });
    assertDom(deleteButton, 'style', { color: '#d32f2f' }, false);

    fireEvent.click(deleteButton);

    assertCalled(confirmSpy, false);
    assertCalled(onChange, true);
    assertDom(screen.getByText('foo'), 'in-document', undefined, false);

    confirmSpy.mock.restore();
  });

  it('deletes the property from the schema after confirming', async () => {
    const confirmSpy = mockMethod(window, 'confirm').mock.mockImplementation(() => true);
    let latestSchema: any = null;
    const onChange = mockFunction((next) => { latestSchema = next; });
    const testSchema = { type: 'object', properties: { foo: { type: 'string' }, bar: { type: 'string' } } } as any;

    render(<GraphicalSchemaEditor schema={testSchema} onChange={onChange} />);

    const fooLabel = await screen.findByText('foo');
    fireEvent.contextMenu(fooLabel);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Property' }));

    await waitFor(() => assertCalled(onChange, false));
    assertEqual(latestSchema.properties.foo, undefined, false, false);
    assertBoolean(latestSchema.properties.bar !== undefined, true, false);

    confirmSpy.mock.restore();
  });

  it('deletes an XSD complexType and cascades to remove referencing elements', async () => {
    const confirmSpy = mockMethod(window, 'confirm').mock.mockImplementation(() => true);
    let latestSchema: any = null;
    const onChange = mockFunction((next) => { latestSchema = next; });
    const initialSchema = {
      'xs:schema': {
        'xs:complexType': [
          { '@attributes': { name: 'AddressType' }, 'xs:attribute': [{ '@attributes': { name: 'city', type: 'xs:string' } }] },
        ],
        'xs:element': [
          { '@attributes': { name: 'Root', type: 'AddressType' } },
        ],
      },
    } as any;

    render(<GraphicalSchemaEditor schema={initialSchema} schemaLanguage="xml" onChange={onChange} />);

    const complexTypeLabel = await screen.findByText('AddressType');
    fireEvent.contextMenu(complexTypeLabel);
    const deleteButton = await screen.findByRole('button', { name: 'Delete ComplexType' });
    assertDom(deleteButton, 'style', { color: '#d32f2f' }, false);
    fireEvent.click(deleteButton);

    await waitFor(() => assertCalled(onChange, false));
    assertLength(latestSchema['xs:schema']['xs:complexType'] ?? [], 0, false);
    // The referencing element (type="AddressType") is removed too since it's a global type.
    assertLength(latestSchema['xs:schema']['xs:element'] ?? [], 0, false);

    confirmSpy.mock.restore();
  });

  it('deletes version-number on the expanded Model branch without creating numeric phantom fields', { timeout: 20000 }, async () => {
    const confirmSpy = mockMethod(window, 'confirm').mock.mockImplementation(() => true);
    const xsdPath = path.join(process.cwd(), 'public', 'schemas', 'EigerModelType.xsd');
    const xsd = fs.readFileSync(xsdPath, 'utf-8');
    const parsed = parseMarkup(xsd, 'xml');

    let latestSchema: any = parsed;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(parsed);
      return (
        <GraphicalSchemaEditor
          schema={currentSchema}
          schemaLanguage="xml"
          onChange={(next) => {
            latestSchema = next as any;
            setCurrentSchema(next as any);
          }}
        />
      );
    }

    render(<StatefulXmlEditor />);

    await expandNodeByDataId('1.element_0');
    await expandNodeByDataId('1.element_0.sequence.element_0');
    await expandNodeByDataId('1.element_0.sequence.element_0.sequence.element_0');

    const modelVersionAttrNode = document.querySelector('.react-flow__node[data-id="1.element_0.sequence.element_0.sequence.element_0.base.attribute_0"]');
    assertDom(modelVersionAttrNode, 'in-document', undefined, false);

    fireEvent.contextMenu(modelVersionAttrNode as Element);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Attribute' }));

    await waitFor(() => {
      const modelType = (latestSchema as any)?.['xs:schema']?.['xs:complexType']?.find(
        (ct: any) => ct?.['@attributes']?.name === 'modelType'
      );
      const attrs = Array.isArray(modelType?.['xs:attribute']) ? modelType['xs:attribute'] : [];
      assertEqual(attrs.some((a: any) => a?.['@attributes']?.name === 'version-number'), false, false, false);

      const topLevelProps = (latestSchema as any)?.properties;
      assertEqual(topLevelProps?.['0'], undefined, false, false);
      assertEqual(topLevelProps?.['1'], undefined, false, false);
    });

    confirmSpy.mock.restore();
  });

  it('removes modelType version-number in complexType editor without creating 0:/1: ghost nodes', { timeout: 20000 }, async () => {
    const xsdPath = path.join(process.cwd(), 'public', 'schemas', 'EigerModelType.xsd');
    const xsd = fs.readFileSync(xsdPath, 'utf-8');
    const parsed = parseMarkup(xsd, 'xml');

    let latestSchema: any = parsed;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(parsed);
      return (
        <GraphicalSchemaEditor
          schema={currentSchema}
          schemaLanguage="xml"
          onChange={(next) => {
            latestSchema = next as any;
            setCurrentSchema(next as any);
          }}
        />
      );
    }

    render(<StatefulXmlEditor />);

    const modelTypeNode = await screen.findByText('modelType');
    fireEvent.click(modelTypeNode);

    assertDom(await screen.findByText('ComplexType Editor'), 'in-document', undefined, false);

    const versionInput = await screen.findByDisplayValue('version-number');
    let cursor: Element | null = versionInput;
    let removeButton: Element | null = null;
    while (cursor && !removeButton) {
      removeButton = Array.from(cursor.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Remove') ?? null;
      cursor = cursor.parentElement;
    }
    assertBoolean(removeButton, true, false);
    fireEvent.click(removeButton as Element);

    await waitFor(() => {
      const modelType = (latestSchema as any)?.['xs:schema']?.['xs:complexType']?.find(
        (ct: any) => ct?.['@attributes']?.name === 'modelType'
      );
      const attrs = Array.isArray(modelType?.['xs:attribute']) ? modelType['xs:attribute'] : [];
      assertEqual(attrs.some((a: any) => a?.['@attributes']?.name === 'version-number'), false, false, false);
    });

    assertDom(screen.queryByText('0:'), 'in-document', undefined, true);
    assertDom(screen.queryByText('1:'), 'in-document', undefined, true);
  });

});
