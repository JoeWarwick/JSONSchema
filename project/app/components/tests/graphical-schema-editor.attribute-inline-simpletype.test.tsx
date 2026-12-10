import { beforeEach, describe, it } from 'node:test';
import { assertDom, assertEqual } from '~/test/node-test-helpers';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { GraphicalSchemaEditor } from '../graphical-schema-editor';
import { expandAllGraphNodes } from '../test-fixtures/expand-all-nodes';

// Covers editing an `xs:attribute`'s inline (anonymous) `xs:simpleType` — including a nested
// `xs:union` with an anonymous member `xs:restriction`/`xs:enumeration`, and a nested `xs:list`
// with an anonymous item `xs:restriction`/`xs:enumeration` — mirroring the real-world shape
// used by EigerModelType.xsd's `extend-type` and `services-used-in` attributes.
describe('GraphicalSchemaEditor - XML attribute inline simpleType (union/list + enumeration) editing', () => {
  beforeEach(() => {
    delete (globalThis as any).__graphicalSchemaExpansionState;
  });

  function buildSchema() {
    return {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'modelType' },
            'xs:attribute': [
              {
                '@attributes': { name: 'extend-type', default: 'PersistedExtensibleDataObjectBase' },
                'xs:simpleType': {
                  'xs:union': {
                    '@attributes': { memberTypes: 'xs:string' },
                    'xs:simpleType': {
                      'xs:restriction': {
                        '@attributes': { base: 'xs:string' },
                        'xs:enumeration': [
                          { '@attributes': { value: 'PersistedExtensibleDataObjectBase' } },
                          { '@attributes': { value: 'ExtensibleDataObjectBase' } },
                          { '@attributes': { value: 'None' } },
                        ],
                      },
                    },
                  },
                },
              },
              {
                '@attributes': { name: 'services-used-in' },
                'xs:simpleType': {
                  'xs:list': {
                    'xs:simpleType': {
                      'xs:restriction': {
                        '@attributes': { base: 'xs:string' },
                        'xs:enumeration': [
                          { '@attributes': { value: 'Management' } },
                          { '@attributes': { value: 'User' } },
                          { '@attributes': { value: 'Tenant' } },
                          { '@attributes': { value: 'SearchField' } },
                        ],
                      },
                    },
                  },
                },
              },
            ],
          },
        ],
      },
    } as any;
  }

  function StatefulXmlEditor({ initialSchema, onLatest }: { initialSchema: any; onLatest: (s: any) => void }) {
    const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
    return (
      <GraphicalSchemaEditor
        schema={currentSchema}
        schemaLanguage="xml"
        onChange={(next) => {
          onLatest(next);
          setCurrentSchema(next as any);
        }}
      />
    );
  }

  const getExtendTypeAttr = (schema: any) => schema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:attribute']?.[0];
  const getServicesAttr = (schema: any) => schema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:attribute']?.[1];

  const extendTypeAttributeNodeId = '1.complexType_0.attribute_0';
  const extendTypeSimpleTypeNodeId = `${extendTypeAttributeNodeId}.simpleType`;
  const servicesAttributeNodeId = '1.complexType_0.attribute_1';
  const servicesSimpleTypeNodeId = `${servicesAttributeNodeId}.simpleType`;

  const clickNode = (nodeId: string) => {
    const el = document.querySelector(`.react-flow__node[data-id="${nodeId}"]`);
    assertEqual(el, null, false, true);
    fireEvent.click(el as Element);
  };

  it('shows a note on the Attribute Editor and a separate SimpleType Editor child node for the extend-type attribute', async () => {
    render(<GraphicalSchemaEditor schema={buildSchema()} schemaLanguage="xml" onChange={() => {}} />);
    await expandAllGraphNodes();

    fireEvent.click(await screen.findByText('extend-type'));
    assertDom(await screen.findByText('Attribute Editor'), 'in-document', undefined, false);
    assertDom(await screen.findByText(/This attribute has an inline SimpleType/), 'in-document', undefined, false);

    await waitFor(() => {
      assertEqual(document.querySelector(`.react-flow__node[data-id="${extendTypeSimpleTypeNodeId}"]`), null, false, true);
    });

    clickNode(extendTypeSimpleTypeNodeId);
    assertDom(await screen.findByText('SimpleType Editor'), 'in-document', undefined, false);

    assertDom(await screen.findByLabelText('SimpleType Mode'), 'value', 'union', false);
    assertDom(await screen.findByLabelText('SimpleType Union Member Types'), 'value', 'xs:string', false);
    assertDom(await screen.findByLabelText('SimpleType member 1 Mode'), 'value', 'restriction', false);
    assertDom(await screen.findByLabelText('SimpleType member 1 enumeration value 1'), 'value', 'PersistedExtensibleDataObjectBase', false);
    assertDom(await screen.findByLabelText('SimpleType member 1 enumeration value 2'), 'value', 'ExtensibleDataObjectBase', false);
    assertDom(await screen.findByLabelText('SimpleType member 1 enumeration value 3'), 'value', 'None', false);
  });

  it('adds, reorders, edits, and removes enumeration values on the nested union member restriction', async () => {
    let latestSchema = buildSchema();
    render(<StatefulXmlEditor initialSchema={latestSchema} onLatest={(s) => { latestSchema = s; }} />);
    await expandAllGraphNodes();

    await screen.findByText('extend-type');
    await waitFor(() => {
      assertEqual(document.querySelector(`.react-flow__node[data-id="${extendTypeSimpleTypeNodeId}"]`), null, false, true);
    });
    clickNode(extendTypeSimpleTypeNodeId);
    await screen.findByLabelText('SimpleType member 1 Mode');

    // Add a new enumeration value
    const newValueInput = await screen.findByLabelText('SimpleType member 1 enumeration new value');
    fireEvent.change(newValueInput, { target: { value: 'Custom' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => {
      const enumeration = getExtendTypeAttr(latestSchema)?.['xs:simpleType']?.['xs:union']?.['xs:simpleType']?.['xs:restriction']?.['xs:enumeration'];
      assertEqual(enumeration.map((e: any) => e['@attributes'].value), [
        'PersistedExtensibleDataObjectBase', 'ExtensibleDataObjectBase', 'None', 'Custom',
      ], true, false);
    });

    // Move the first value down (swap with second)
    fireEvent.click(await screen.findByLabelText('SimpleType member 1 enumeration move down 1'));
    await waitFor(() => {
      const enumeration = getExtendTypeAttr(latestSchema)?.['xs:simpleType']?.['xs:union']?.['xs:simpleType']?.['xs:restriction']?.['xs:enumeration'];
      assertEqual(enumeration.map((e: any) => e['@attributes'].value), [
        'ExtensibleDataObjectBase', 'PersistedExtensibleDataObjectBase', 'None', 'Custom',
      ], true, false);
    });

    // Edit a value directly
    const secondValueInput = await screen.findByLabelText('SimpleType member 1 enumeration value 2');
    fireEvent.change(secondValueInput, { target: { value: 'RenamedBase' } });
    await waitFor(() => {
      const enumeration = getExtendTypeAttr(latestSchema)?.['xs:simpleType']?.['xs:union']?.['xs:simpleType']?.['xs:restriction']?.['xs:enumeration'];
      assertEqual(enumeration.map((e: any) => e['@attributes'].value), [
        'ExtensibleDataObjectBase', 'RenamedBase', 'None', 'Custom',
      ], true, false);
    });

    // Remove a value
    fireEvent.click(await screen.findByLabelText('SimpleType member 1 enumeration remove 3'));
    await waitFor(() => {
      const enumeration = getExtendTypeAttr(latestSchema)?.['xs:simpleType']?.['xs:union']?.['xs:simpleType']?.['xs:restriction']?.['xs:enumeration'];
      assertEqual(enumeration.map((e: any) => e['@attributes'].value), [
        'ExtensibleDataObjectBase', 'RenamedBase', 'Custom',
      ], true, false);
    });
  });

  it('shows and edits the list + nested restriction/enumeration on the services-used-in attribute', async () => {
    let latestSchema = buildSchema();
    render(<StatefulXmlEditor initialSchema={latestSchema} onLatest={(s) => { latestSchema = s; }} />);
    await expandAllGraphNodes();

    await screen.findByText('services-used-in');
    await waitFor(() => {
      assertEqual(document.querySelector(`.react-flow__node[data-id="${servicesSimpleTypeNodeId}"]`), null, false, true);
    });
    clickNode(servicesSimpleTypeNodeId);

    assertDom(await screen.findByLabelText('SimpleType Mode'), 'value', 'list', false);
    assertDom(await screen.findByLabelText('SimpleType has nested simpleType'), 'checked', undefined, false);
    assertDom(await screen.findByLabelText('SimpleType item Mode'), 'value', 'restriction', false);
    assertDom(await screen.findByLabelText('SimpleType item enumeration value 4'), 'value', 'SearchField', false);

    fireEvent.click(await screen.findByLabelText('SimpleType item enumeration remove 1'));
    await waitFor(() => {
      const enumeration = getServicesAttr(latestSchema)?.['xs:simpleType']?.['xs:list']?.['xs:simpleType']?.['xs:restriction']?.['xs:enumeration'];
      assertEqual(enumeration.map((e: any) => e['@attributes'].value), ['User', 'Tenant', 'SearchField'], true, false);
    });
  });

  it('removes the inline SimpleType via the "Remove SimpleType" context menu action, restoring a plain Type input', async () => {
    let latestSchema = buildSchema();
    render(<StatefulXmlEditor initialSchema={latestSchema} onLatest={(s) => { latestSchema = s; }} />);
    await expandAllGraphNodes();

    fireEvent.click(await screen.findByText('extend-type'));
    fireEvent.contextMenu(document.querySelector(`.react-flow__node[data-id="${extendTypeAttributeNodeId}"]`) as Element);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove SimpleType' }));

    await waitFor(() => {
      const attr = getExtendTypeAttr(latestSchema);
      assertEqual(attr?.['xs:simpleType'], undefined, false, false);
      assertEqual(attr?.['@attributes']?.type, 'xs:string', false, false);
    });

    await waitFor(() => {
      assertEqual(document.querySelector(`.react-flow__node[data-id="${extendTypeSimpleTypeNodeId}"]`), null, false, false);
    });

    const typeInput = await screen.findByLabelText('Attribute Type') as HTMLInputElement;
    assertDom(typeInput, 'disabled', undefined, true);
  });

  it('adds a default inline SimpleType via the "Add SimpleType" context menu action on an attribute without one', async () => {
    const schema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'modelType' },
            'xs:attribute': [
              { '@attributes': { name: 'plain-attr', type: 'xs:int' } },
            ],
          },
        ],
      },
    } as any;
    let latestSchema = schema;
    render(<StatefulXmlEditor initialSchema={schema} onLatest={(s) => { latestSchema = s; }} />);
    await expandAllGraphNodes();

    fireEvent.click(await screen.findByText('plain-attr'));
    fireEvent.contextMenu(document.querySelector('.react-flow__node[data-id="1.complexType_0.attribute_0"]') as Element);
    fireEvent.click(await screen.findByRole('button', { name: 'Add SimpleType' }));

    await waitFor(() => {
      const attr = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:attribute']?.[0];
      assertEqual(attr?.['@attributes']?.type, undefined, false, false);
      assertEqual(attr?.['xs:simpleType']?.['xs:restriction']?.['@attributes']?.base, 'xs:int', false, false);
    });

    await waitFor(() => {
      assertEqual(document.querySelector('.react-flow__node[data-id="1.complexType_0.attribute_0.simpleType"]'), null, false, true);
    });

    clickNode('1.complexType_0.attribute_0.simpleType');
    assertDom(await screen.findByText('SimpleType Editor'), 'in-document', undefined, false);
    assertDom(await screen.findByLabelText('SimpleType Mode'), 'value', 'restriction', false);
    assertDom(await screen.findByLabelText('SimpleType Restriction Base'), 'value', 'xs:int', false);
  });
});
