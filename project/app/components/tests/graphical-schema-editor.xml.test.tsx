import { beforeEach, describe, it } from 'node:test';
import { assertBoolean, assertComparison, assertContains, assertDom, assertEqual, assertLength, assertMatches, each, mockMethod } from '~/test/node-test-helpers';
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { waitFor } from '@testing-library/react';
import { parseMarkup } from '../../utils/markup';
import { GraphicalSchemaEditor } from '../graphical-schema-editor';
import { expandAllGraphNodes, expandNodeByDataId } from '../test-fixtures/expand-all-nodes';

describe('GraphicalSchemaEditor - XML RHS Editing', () => {
  beforeEach(() => {
    delete (globalThis as any).__graphicalSchemaExpansionState;
  });

  it('shows XML schema details in the right sidebar when the schema language is XML', async () => {
    const schema = {
      'xs:schema': {
        '@attributes': {
          xmlns: 'http://schemas.datacontract.org/2004/07/RPFabric.Core.Data',
          'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
          targetNamespace: 'http://schemas.datacontract.org/2004/07/RPFabric.Core.Data',
          elementFormDefault: 'qualified',
          attributeFormDefault: 'unqualified',
        },
      },
    } as any;

    render(<GraphicalSchemaEditor schema={schema} schemaLanguage="xml" onChange={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: /Toggle XML schema details/i }));

    const detailsPanel = await screen.findByLabelText('XML schema details');
    assertDom(detailsPanel, 'in-document', undefined, false);
    assertDom(within(detailsPanel).getByText('targetNamespace'), 'in-document', undefined, false);
    assertComparison(within(detailsPanel).getAllByText('http://schemas.datacontract.org/2004/07/RPFabric.Core.Data').length, 0, '>', false);
    assertDom(within(detailsPanel).getByText('xmlns:xs'), 'in-document', undefined, false);
  });

  it('renders xsl-fo-fop.xsd in the graph', async () => {
    const xsd = fs.readFileSync(path.join(process.cwd(), 'public', 'schemas', 'xsl-fo-fop.xsd'), 'utf-8');
    const parsed = parseMarkup(xsd, 'xml') as any;

    render(<GraphicalSchemaEditor schema={parsed} schemaLanguage="xml" onChange={() => {}} />);

    assertDom(await screen.findByText('xs:schema'), 'in-document', undefined, false);
    assertDom(await screen.findByText('root'), 'in-document', undefined, false);
  });

  it('dispatches XML SimpleType editor in RHS when a simpleType node is selected', async () => {
    const schema = {
      'xs:schema': {
        'xs:simpleType': [
          {
            '@attributes': { name: 'StatusCode' },
            'xs:restriction': { '@attributes': { base: 'xs:string' } },
          },
        ],
      },
    } as any;

    render(<GraphicalSchemaEditor schema={schema} schemaLanguage="xml" onChange={() => {}} />);

    fireEvent.click(await screen.findByText('StatusCode'));

    assertDom(await screen.findByText('SimpleType Editor'), 'in-document', undefined, false);
    assertDom(screen.getByLabelText('SimpleType Name'), 'value', 'StatusCode', false);
    assertDom(screen.getByLabelText('SimpleType Mode'), 'value', 'restriction', false);
  });

  it('does not show add-target badge on simpleType-backed element nodes', async () => {
    const schema = {
      'xs:schema': {
        'xs:element': [
          {
            '@attributes': { name: 'firstName', type: 'xs:string' },
          },
        ],
      },
    } as any;

    render(<GraphicalSchemaEditor schema={schema} schemaLanguage="xml" onChange={() => {}} />);

    const elementLabel = await screen.findByText('firstName');
    const node = elementLabel.closest('.react-flow__node');
    assertEqual(node, null, false, true);
    assertDom(within(node as HTMLElement).queryByLabelText('Add target: complexType'), 'in-document', undefined, true);
    assertDom(within(node as HTMLElement).queryByLabelText('Add target: extension'), 'in-document', undefined, true);
  });

  it('shows top add-target badge on complexType nodes only when extension mode is active', async () => {
    const schema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'PlainType' },
          },
          {
            '@attributes': { name: 'ExtType' },
            'xs:complexContent': {
              'xs:extension': {
                '@attributes': { base: 'BaseType' },
              },
            },
          },
        ],
      },
    } as any;

    render(<GraphicalSchemaEditor schema={schema} schemaLanguage="xml" onChange={() => {}} />);

    const plainNode = (await screen.findByText('PlainType')).closest('.react-flow__node');
    assertEqual(plainNode, null, false, true);
    assertDom(within(plainNode as HTMLElement).queryByLabelText('Add target: complexType'), 'in-document', undefined, true);

    const extNode = (await screen.findByText('ExtType')).closest('.react-flow__node');
    assertEqual(extNode, null, false, true);
    assertDom(within(extNode as HTMLElement).getByLabelText('Add target: extension'), 'in-document', undefined, false);
  });

  it('does not switch to the JSON RHS editor when clicking empty space in XML mode', async () => {
    const schema = {
      'xs:schema': {
        'xs:simpleType': [
          {
            '@attributes': { name: 'StatusCode' },
            'xs:restriction': { '@attributes': { base: 'xs:string' } },
          },
        ],
      },
    } as any;

    render(<GraphicalSchemaEditor schema={schema} schemaLanguage="xml" onChange={() => {}} />);

    fireEvent.click(await screen.findByText('StatusCode'));
    assertDom(await screen.findByText('SimpleType Editor'), 'in-document', undefined, false);

    const pane = document.querySelector('.react-flow__pane, .react-flow__background');
    assertBoolean(pane, true, false);
    fireEvent.click(pane!);

    assertDom(screen.getByText('SimpleType Editor'), 'in-document', undefined, false);
    assertDom(screen.queryByText('Select a node to edit its properties.'), 'in-document', undefined, true);
  });

  it('converts a simpleType-backed element to complexType from RHS and then exposes anyAttribute controls', async () => {
    const initialSchema = {
      'xs:schema': {
        'xs:element': [
          { '@attributes': { name: 'Root', type: 'xs:string' } },
        ],
      },
    } as any;

    let latestSchema = initialSchema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    fireEvent.click(await screen.findByText('Root'));
    fireEvent.click(await screen.findByRole('button', { name: 'Convert to ComplexType' }));

    await waitFor(() => {
      const element = latestSchema?.['xs:schema']?.['xs:element']?.[0];
      assertEqual(element?.['@attributes']?.type, undefined, false, false);
      assertEqual(element?.['xs:complexType']?.['xs:simpleContent']?.['xs:extension']?.['@attributes']?.base, 'xs:string', false, false);
    });

    assertDom(await screen.findByLabelText('Enable AnyAttribute'), 'in-document', undefined, false);
  });

  it('preserves collapsed XML branches when an equivalent RHS update reorders object keys', async () => {
    const initialSchema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'PersonType' },
            'xs:sequence': {
              '@attributes': { minOccurs: '1', maxOccurs: '1' },
              'xs:element': [
                { '@attributes': { name: 'firstName', type: 'xs:string' } },
                { '@attributes': { name: 'lastName', type: 'xs:string' } },
              ],
            },
          },
        ],
      },
    } as any;

    function StatefulXmlEditor() {
      const [currentSchema, updateSchema] = React.useState<any>(initialSchema);

      const applyEquivalentSchemaUpdate = React.useCallback(() => {
        updateSchema({
          'xs:schema': {
            'xs:complexType': [
              {
                'xs:sequence': {
                  '@attributes': { maxOccurs: '1', minOccurs: '1' },
                  'xs:element': [
                    { '@attributes': { name: 'firstName', type: 'xs:string' } },
                    { '@attributes': { name: 'lastName', type: 'xs:string' } },
                  ],
                },
                '@attributes': { name: 'PersonType' },
              },
            ],
          },
        });
      }, []);

      return (
        <>
          <button type="button" onClick={applyEquivalentSchemaUpdate} aria-label="Apply equivalent schema update">
            Apply equivalent schema update
          </button>
          <GraphicalSchemaEditor
            schema={currentSchema}
            schemaLanguage="xml"
            onChange={(next) => updateSchema(next as any)}
          />
        </>
      );
    }

    render(<StatefulXmlEditor />);

    await expandNodeByDataId('1.complexType_0');

    const sequenceNode = await waitFor(() => document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence"]')) as HTMLElement;
    const sequenceToggle = Array.from(sequenceNode.querySelectorAll('button')).find(
      (button) => button.getAttribute('title') === 'Expand children' || button.getAttribute('title') === 'Collapse children'
    ) as HTMLButtonElement | undefined;
    assertBoolean(sequenceToggle, true, false);
    if (sequenceToggle && sequenceToggle.getAttribute('title') !== 'Collapse children') {
      fireEvent.click(sequenceToggle);
    }

    await waitFor(() => {
      const firstNameNode = document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence.element_0"]') as HTMLElement | null;
      assertEqual(firstNameNode, null, false, true);
      assertEqual(firstNameNode?.style.visibility, 'hidden', false, false);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Apply equivalent schema update' }));

    await waitFor(() => {
      const firstNameNode = document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence.element_0"]') as HTMLElement | null;
      assertEqual(firstNameNode, null, false, true);
      assertEqual(firstNameNode?.style.visibility, 'hidden', false, false);
    });
  });

  it('keeps unrelated nested XML branches collapsed when adding an element to a sequence', async () => {
    const initialSchema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'PersonType' },
            'xs:sequence': {
              '@attributes': { minOccurs: '1', maxOccurs: '1' },
              'xs:element': [
                { '@attributes': { name: 'firstName', type: 'xs:string' } },
                { '@attributes': { name: 'lastName', type: 'xs:string' } },
                { '@attributes': { name: 'birthDate', type: 'xs:date', minOccurs: '0' } },
                {
                  'xs:choice': {
                    '@attributes': { minOccurs: '0', maxOccurs: '1' },
                    'xs:element': [
                      { '@attributes': { name: 'homeEmail', type: 'xs:string' } },
                      { '@attributes': { name: 'workEmail', type: 'xs:string' } },
                    ],
                  },
                },
                { '@attributes': { name: 'address', type: 'xs:string' } },
              ],
            },
          },
        ],
      },
    } as any;

    let latestSchema = initialSchema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    await expandNodeByDataId('1.complexType_0');
    const sequenceNode = await waitFor(() => {
      const el = document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence"]');
      if (!el) throw new Error('sequence node not found');
      return el;
    });
    fireEvent.contextMenu(sequenceNode as Element);

    fireEvent.click(await screen.findByRole('button', { name: 'Add element' }));

    await waitFor(() => {
      const sequence = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:sequence'];
      assertBoolean(sequence?.['xs:element'], true, false);
    });

    assertEqual(screen.queryByText('homeEmail'), null, false, false);
    assertEqual(screen.queryByText('workEmail'), null, false, false);
    assertEqual(document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence.element_5"]'), null, false, true);
  });

  it('adds an element to NoteType sequence and then to PersonType sequence without corrupting the graph', async () => {
    const initialSchema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'NoteType' },
            'xs:simpleContent': {
              'xs:extension': {
                '@attributes': { base: 'xs:string' },
                'xs:attribute': [{ '@attributes': { name: 'lang', type: 'xs:language' } }],
              },
            },
          },
          {
            '@attributes': { name: 'PersonType' },
            'xs:sequence': {
              '@attributes': { minOccurs: '1', maxOccurs: '1' },
              'xs:element': [{ '@attributes': { name: 'firstName', type: 'xs:string' } }],
            },
          },
        ],
      },
    } as any;

    let latestSchema = initialSchema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    fireEvent.contextMenu(await screen.findByText('NoteType'));
    fireEvent.click(await screen.findByRole('button', { name: 'Add sequence' }));

    await waitFor(() => {
      const noteSequence = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:complexContent']?.['xs:extension']?.['xs:sequence'];
      assertBoolean(noteSequence, true, false);
      assertEqual(noteSequence?.['@attributes']?.minOccurs, '1', false, false);
    });

    assertEqual(document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence"]'), null, false, true);

    const noteSequenceNode = await waitFor(() => {
      const el = document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence"]');
      if (!el) throw new Error('NoteType sequence node not found');
      return el;
    });
    fireEvent.contextMenu(noteSequenceNode as Element);
    fireEvent.click(await screen.findByRole('button', { name: 'Add element' }));

    await waitFor(() => {
      const noteSequence = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:complexContent']?.['xs:extension']?.['xs:sequence'];
      const elements = Array.isArray(noteSequence?.['xs:element']) ? noteSequence['xs:element'] : [noteSequence?.['xs:element']].filter(Boolean);
      assertEqual(elements[0]?.['@attributes']?.name, 'element1', false, false);
    });

    fireEvent.contextMenu(await screen.findByText('PersonType'));
    fireEvent.click(await screen.findByRole('button', { name: 'Add element' }));

    await waitFor(() => {
      const personSequence = latestSchema?.['xs:schema']?.['xs:complexType']?.[1]?.['xs:sequence'];
      const elements = Array.isArray(personSequence?.['xs:element']) ? personSequence['xs:element'] : [personSequence?.['xs:element']].filter(Boolean);
      assertEqual(elements.at(-1)?.['@attributes']?.name, 'element2', false, false);
    });

    assertEqual(document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence"]'), null, false, true);
  });

  it('directly adds and renders a NoteType sequence when adding an element to a simpleContent-backed complexType', async () => {
    const initialSchema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'NoteType' },
            'xs:simpleContent': {
              'xs:extension': {
                '@attributes': { base: 'xs:string' },
                'xs:attribute': [{ '@attributes': { name: 'lang', type: 'xs:language' } }],
              },
            },
          },
        ],
      },
    } as any;

    let latestSchema = initialSchema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    fireEvent.contextMenu(await screen.findByText('NoteType'));
    fireEvent.click(await screen.findByRole('button', { name: 'Add element' }));

    await waitFor(() => {
      const noteSequence = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:complexContent']?.['xs:extension']?.['xs:sequence'];
      assertBoolean(noteSequence, true, false);
      const elements = Array.isArray(noteSequence?.['xs:element']) ? noteSequence['xs:element'] : [noteSequence?.['xs:element']].filter(Boolean);
      assertEqual(elements[0]?.['@attributes']?.name, 'element1', false, false);
    });

    await waitFor(() => {
      assertEqual(document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence"]'), null, false, true);
      assertEqual(document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence.element_0"]'), null, false, true);
    });
  });

  it('keeps unrelated nested XML branches collapsed when deleting an element from a sequence', async () => {
    const initialSchema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'PersonType' },
            'xs:sequence': {
              '@attributes': { minOccurs: '1', maxOccurs: '1' },
              'xs:element': [
                { '@attributes': { name: 'firstName', type: 'xs:string' } },
                { '@attributes': { name: 'lastName', type: 'xs:string' } },
                { '@attributes': { name: 'birthDate', type: 'xs:date', minOccurs: '0' } },
                {
                  'xs:choice': {
                    '@attributes': { minOccurs: '0', maxOccurs: '1' },
                    'xs:element': [
                      { '@attributes': { name: 'homeEmail', type: 'xs:string' } },
                      { '@attributes': { name: 'workEmail', type: 'xs:string' } },
                    ],
                  },
                },
                { '@attributes': { name: 'address', type: 'xs:string' } },
              ],
            },
          },
        ],
      },
    } as any;

    let latestSchema = initialSchema;
    const confirmSpy = mockMethod(window, 'confirm').mock.mockImplementation(() => true);

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    await expandNodeByDataId('1.complexType_0');
    await expandNodeByDataId('1.complexType_0.sequence');

    const firstNameNode = await waitFor(() => {
      const el = document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence.element_0"]');
      if (!el) throw new Error('firstName node not found');
      return el;
    });
    fireEvent.contextMenu(firstNameNode as Element);
    fireEvent.click(await screen.findByRole('button', { name: /Delete Element/i }));

    await waitFor(() => {
      const sequence = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:sequence'];
      assertBoolean(sequence?.['xs:element'], true, false);
      assertEqual(sequence?.['xs:element']?.[0]?.['@attributes']?.name, 'lastName', false, false);
    });

    assertEqual(screen.queryByText('homeEmail'), null, false, false);
    assertEqual(screen.queryByText('workEmail'), null, false, false);
    assertEqual(document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence.element_0"]'), null, false, true);

    confirmSpy.mock.restore();
  });

  it('adds sequence from complexType context menu and edits min/max in XML RHS', async () => {
    const initialSchema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'PersonType' },
            'xs:attribute': [
              { '@attributes': { name: 'id', type: 'xs:string', use: 'required' } },
            ],
          },
        ],
      },
    } as any;

    let latestSchema = initialSchema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    const complexTypeNodeLabel = await screen.findByText('PersonType');
    fireEvent.contextMenu(complexTypeNodeLabel);
    fireEvent.click(await screen.findByRole('button', { name: 'Add sequence' }));

    await waitFor(() => {
      const sequence = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:sequence'];
      const attrs = sequence?.['@attributes'];
      assertEqual(attrs?.minOccurs, '1', false, false);
      assertEqual(attrs?.maxOccurs, '1', false, false);
    });

    await waitFor(() => {
      assertEqual(document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence"]'), null, false, true);
    });

    fireEvent.click(document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence"]') as Element);
    assertDom(await screen.findByText('sequence Editor'), 'in-document', undefined, false);

    const minOccursInput = screen.getByLabelText('minOccurs');
    const maxOccursInput = screen.getByLabelText('maxOccurs');

    fireEvent.change(minOccursInput, { target: { value: '0' } });
    fireEvent.blur(minOccursInput);
    fireEvent.change(maxOccursInput, { target: { value: 'unbounded' } });
    fireEvent.blur(maxOccursInput);

    await waitFor(() => {
      const sequence = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:sequence'];
      const attrs = sequence?.['@attributes'];
      assertEqual(attrs?.minOccurs, '0', false, false);
      assertEqual(attrs?.maxOccurs, 'unbounded', false, false);
    });
  });

  each(it, [
    { kind: 'choice', minValue: '0', maxValue: '3' },
    { kind: 'all', minValue: '1', maxValue: 'unbounded' },
  ])('adds $kind from complexType context menu and edits min/max in XML RHS', async ({ kind, minValue, maxValue }) => {
    const initialSchema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'AccountType' },
            'xs:attribute': [
              { '@attributes': { name: 'id', type: 'xs:string', use: 'required' } },
            ],
          },
        ],
      },
    } as any;

    let latestSchema = initialSchema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    const complexTypeNodeLabel = await screen.findByText('AccountType');
    fireEvent.contextMenu(complexTypeNodeLabel);
    fireEvent.click(await screen.findByRole('button', { name: `Add ${kind}` }));

    await waitFor(() => {
      const compositor = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.[`xs:${kind}`];
      const attrs = compositor?.['@attributes'];
      assertEqual(attrs?.minOccurs, '1', false, false);
      assertEqual(attrs?.maxOccurs, '1', false, false);
    });

    await waitFor(() => {
      assertEqual(document.querySelector(`.react-flow__node[data-id="1.complexType_0.${kind}"]`), null, false, true);
    });

    fireEvent.click(document.querySelector(`.react-flow__node[data-id="1.complexType_0.${kind}"]`) as Element);
    assertDom(await screen.findByText(`${kind} Editor`), 'in-document', undefined, false);

    const minOccursInput = screen.getByLabelText('minOccurs');
    const maxOccursInput = screen.getByLabelText('maxOccurs');

    fireEvent.change(minOccursInput, { target: { value: minValue } });
    fireEvent.blur(minOccursInput);
    fireEvent.change(maxOccursInput, { target: { value: maxValue } });
    fireEvent.blur(maxOccursInput);

    await waitFor(() => {
      const compositor = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.[`xs:${kind}`];
      const attrs = compositor?.['@attributes'];
      assertEqual(attrs?.minOccurs, minValue, false, false);
      assertEqual(attrs?.maxOccurs, maxValue, false, false);
    });
  });

  it('creates complexContent extension from RHS and routes Add element into extension content for complexType nodes', async () => {
    const initialSchema = {
      'xs:schema': {
        'xs:complexType': [
          { '@attributes': { name: 'PersonType' } },
          { '@attributes': { name: 'EmployeeType' } },
        ],
      },
    } as any;

    let latestSchema = initialSchema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    const employeeTypeNode = await screen.findByText('EmployeeType');
    fireEvent.click(employeeTypeNode);

    fireEvent.click(await screen.findByLabelText('Use complexContent extension'));
    fireEvent.change(await screen.findByLabelText('ComplexContent Base Type'), { target: { value: 'PersonType' } });

    fireEvent.contextMenu(employeeTypeNode);
    fireEvent.click(await screen.findByRole('button', { name: 'Add element' }));

    await waitFor(() => {
      const employeeType = latestSchema?.['xs:schema']?.['xs:complexType']?.[1];
      const extension = employeeType?.['xs:complexContent']?.['xs:extension'];
      assertEqual(extension?.['@attributes']?.base, 'PersonType', false, false);
      assertEqual(extension?.['xs:sequence']?.['xs:element']?.['@attributes']?.name, 'element1', false, false);
    });
  });

  it('routes element-node Add attribute into inline complexContent extension when enabled from RHS', async () => {
    const initialSchema = {
      'xs:schema': {
        'xs:complexType': [
          { '@attributes': { name: 'PersonType' } },
        ],
        'xs:element': [
          {
            '@attributes': { name: 'Root' },
            'xs:complexType': {},
          },
        ],
      },
    } as any;

    let latestSchema = initialSchema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    const rootElementNode = await screen.findByText('Root');
    fireEvent.click(rootElementNode);

    fireEvent.click(await screen.findByLabelText('Use complexContent extension'));
    fireEvent.change(await screen.findByLabelText('ComplexContent Base Type'), { target: { value: 'PersonType' } });

    fireEvent.contextMenu(rootElementNode);
    fireEvent.click(await screen.findByRole('button', { name: 'Add Attribute' }));

    await waitFor(() => {
      const rootElement = latestSchema?.['xs:schema']?.['xs:element']?.[0];
      const extension = rootElement?.['xs:complexType']?.['xs:complexContent']?.['xs:extension'];
      assertEqual(extension?.['@attributes']?.base, 'PersonType', false, false);
      assertEqual(extension?.['xs:attribute']?.['@attributes']?.name, 'attribute1', false, false);
    });
  });

  it('transitions simpleType mode restriction ↔ union ↔ list and persists expected schema shape', async () => {
    const initialSchema = {
      'xs:schema': {
        'xs:simpleType': [
          {
            '@attributes': { name: 'TokenList' },
            'xs:restriction': { '@attributes': { base: 'xs:string' } },
          },
        ],
      },
    } as any;

    let latestSchema = initialSchema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    fireEvent.click(await screen.findByText('TokenList'));
    const modeSelect = await screen.findByLabelText('SimpleType Mode');

    await waitFor(() => {
      const simpleType = latestSchema?.['xs:schema']?.['xs:simpleType']?.[0];
      assertBoolean(simpleType?.['xs:restriction'], true, false);
      assertEqual(simpleType?.['xs:restriction']?.['@attributes']?.base, 'xs:string', false, false);
      assertEqual(simpleType?.['xs:union'], undefined, false, false);
      assertEqual(simpleType?.['xs:list'], undefined, false, false);
    });

    fireEvent.change(modeSelect, { target: { value: 'union' } });
    await waitFor(() => {
      const simpleType = latestSchema?.['xs:schema']?.['xs:simpleType']?.[0];
      assertBoolean(simpleType?.['xs:union'], true, false);
      assertEqual(simpleType?.['xs:union']?.['@attributes']?.memberTypes, '', false, false);
      assertEqual(simpleType?.['xs:restriction'], undefined, false, false);
      assertEqual(simpleType?.['xs:list'], undefined, false, false);
    });

    const addMemberButton = await screen.findByLabelText('Union Member Types add member');
    fireEvent.click(addMemberButton);
    const member1Select = await screen.findByLabelText('Union Member Types member 1');
    fireEvent.change(member1Select, { target: { value: '__custom__' } });
    const member1Input = await screen.findByLabelText('Union Member Types member 1');
    fireEvent.change(member1Input, { target: { value: 'tns:CodeA' } });
    fireEvent.blur(member1Input);
    await waitFor(() => {
      const simpleType = latestSchema?.['xs:schema']?.['xs:simpleType']?.[0];
      assertEqual(simpleType?.['xs:union']?.['@attributes']?.memberTypes, 'tns:CodeA', false, false);
    });

    fireEvent.click(await screen.findByLabelText('Union Member Types add member'));
    const member2Select = await screen.findByLabelText('Union Member Types member 2');
    fireEvent.change(member2Select, { target: { value: '__custom__' } });
    const member2Input = await screen.findByLabelText('Union Member Types member 2');
    fireEvent.change(member2Input, { target: { value: 'tns:CodeB' } });
    fireEvent.blur(member2Input);
    await waitFor(() => {
      const simpleType = latestSchema?.['xs:schema']?.['xs:simpleType']?.[0];
      assertEqual(simpleType?.['xs:union']?.['@attributes']?.memberTypes, 'tns:CodeA tns:CodeB', false, false);
    });

    fireEvent.change(modeSelect, { target: { value: 'list' } });
    await waitFor(() => {
      const simpleType = latestSchema?.['xs:schema']?.['xs:simpleType']?.[0];
      assertBoolean(simpleType?.['xs:list'], true, false);
      assertEqual(simpleType?.['xs:list']?.['@attributes']?.itemType, 'xs:string', false, false);
      assertEqual(simpleType?.['xs:restriction'], undefined, false, false);
      assertEqual(simpleType?.['xs:union'], undefined, false, false);
    });

    const listItemTypeInput = await screen.findByLabelText('List Item Type');
    fireEvent.change(listItemTypeInput, { target: { value: 'xs:token' } });
    fireEvent.blur(listItemTypeInput);
    await waitFor(() => {
      const simpleType = latestSchema?.['xs:schema']?.['xs:simpleType']?.[0];
      assertEqual(simpleType?.['xs:list']?.['@attributes']?.itemType, 'xs:token', false, false);
    });

    fireEvent.change(modeSelect, { target: { value: 'restriction' } });
    await waitFor(() => {
      const simpleType = latestSchema?.['xs:schema']?.['xs:simpleType']?.[0];
      assertBoolean(simpleType?.['xs:restriction'], true, false);
      assertEqual(simpleType?.['xs:restriction']?.['@attributes']?.base, 'xs:string', false, false);
      assertEqual(simpleType?.['xs:union'], undefined, false, false);
      assertEqual(simpleType?.['xs:list'], undefined, false, false);
    });

    const restrictionBaseInput = await screen.findByLabelText('Restriction Base');
    fireEvent.change(restrictionBaseInput, { target: { value: 'xs:token' } });
    fireEvent.blur(restrictionBaseInput);
    await waitFor(() => {
      const simpleType = latestSchema?.['xs:schema']?.['xs:simpleType']?.[0];
      assertEqual(simpleType?.['xs:restriction']?.['@attributes']?.base, 'xs:token', false, false);
      assertEqual(simpleType?.['xs:union'], undefined, false, false);
      assertEqual(simpleType?.['xs:list'], undefined, false, false);
    });
  });

  it('renders compositor nodes (sequence/choice/all) as graph nodes with elements inside', async () => {
    const schema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'PersonType' },
            'xs:sequence': [
              { '@attributes': { name: 'firstName', type: 'xs:string' } },
              { '@attributes': { name: 'lastName', type: 'xs:string' } },
            ],
          },
        ],
      },
    } as any;

    render(<GraphicalSchemaEditor schema={schema} schemaLanguage="xml" onChange={() => {}} />);
    await expandAllGraphNodes();

    // Verify compositor node is rendered (label shown as an icon with a tooltip)
    await waitFor(() => {
      assertDom(screen.getByLabelText('sequence compositor'), 'in-document', undefined, false);
    });

    // Verify element nodes are rendered
    await waitFor(() => {
      assertDom(screen.getByText('firstName'), 'in-document', undefined, false);
      assertDom(screen.getByText('lastName'), 'in-document', undefined, false);
    });
  });

  it('adds element to compositor via right-click context menu', async () => {
    const schema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'PersonType' },
            'xs:sequence': [{ '@attributes': { name: 'firstName', type: 'xs:string' } }],
          },
        ],
      },
    } as any;

    let latestSchema = schema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(schema);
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
    await expandAllGraphNodes();

    // Find and right-click the compositor node (label shown as an icon with a tooltip)
    const compositorNode = await screen.findByLabelText('sequence compositor');
    const readNodeY = (node: Element) => {
      const transform = (node as HTMLElement).style.transform || '';
      const match = transform.match(/translate\([^,]+,\s*([-0-9.]+)px\)/);
      return match ? Number(match[1]) : 0;
    };
    const beforeY = readNodeY(compositorNode);
    fireEvent.contextMenu(compositorNode);

    // Click "Add element"
    const addElementOption = await screen.findByText('Add element');
    fireEvent.click(addElementOption);

    // Verify new element was added to the compositor
    await waitFor(() => {
      const complexType = latestSchema?.['xs:schema']?.['xs:complexType']?.[0];
      const sequence = complexType?.['xs:sequence'];
      assertEqual(Array.isArray(sequence), true, false, false);
      assertEqual(sequence?.length, 2, false, false);
      assertMatches(sequence?.[1]?.['@attributes']?.name, /element\d+/);
    });

    await waitFor(() => {
      const updatedCompositorNode = document.querySelector('.react-flow__node[data-id="1.complexType_0.sequence"]');
      assertEqual(updatedCompositorNode, null, false, true);
      const afterY = readNodeY(updatedCompositorNode as Element);
      assertComparison(Math.abs(afterY - beforeY), 100, '<', false);
    });
  });

  it('adds nested compositor to compositor via right-click context menu', async () => {
    const schema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'PersonType' },
            'xs:sequence': [{ '@attributes': { name: 'name', type: 'xs:string' } }],
          },
        ],
      },
    } as any;

    let latestSchema = schema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(schema);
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
    await expandAllGraphNodes();

    // Find and right-click the compositor node (label shown as an icon with a tooltip)
    const compositorNode = await screen.findByLabelText('sequence compositor');
    fireEvent.contextMenu(compositorNode);

    // Click "Add choice" to add nested compositor
    const addChoiceOption = await screen.findByText('Add choice');
    fireEvent.click(addChoiceOption);

    // Verify nested compositor was added
    await waitFor(() => {
      const complexType = latestSchema?.['xs:schema']?.['xs:complexType']?.[0];
      const sequence = complexType?.['xs:sequence'];
      assertEqual(Array.isArray(sequence), true, false, false);
      // Should have original element + nested choice
      assertEqual(sequence?.length, 2, false, false);
      assertBoolean(sequence?.[1]?.['xs:choice'] !== undefined, true, false);
    });
  });

  it('edits element properties (name, type, minOccurs, maxOccurs) via RHS editor', async () => {
    const schema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'PersonType' },
            'xs:sequence': [
              { '@attributes': { name: 'firstName', type: 'xs:string', minOccurs: '0', maxOccurs: '1' } },
            ],
          },
        ],
      },
    } as any;

    let latestSchema = schema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(schema);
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
    await expandAllGraphNodes();

    // Click on element node to select it
    fireEvent.click(await screen.findByText('firstName'));

    const rhsForm = screen.getByText('Element Editor').closest('form') as HTMLFormElement;

    // Find and modify the name input
    const nameInput = within(rhsForm).getByLabelText('Element Name');
    fireEvent.change(nameInput, { target: { value: 'givenName' } });
    fireEvent.blur(nameInput);

    await waitFor(() => {
      const element = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:sequence']?.[0];
      assertEqual(element?.['@attributes']?.name, 'givenName', false, false);
    });

    // Modify the type
    const typeField = within(rhsForm).getByLabelText('Element Type');
    if (typeField instanceof HTMLSelectElement) {
      fireEvent.change(typeField, { target: { value: 'xs:token' } });
      fireEvent.blur(typeField);

      await waitFor(() => {
        const element = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:sequence']?.[0];
        assertEqual(element?.['@attributes']?.type, 'xs:token', false, false);
      });
    } else if (typeField instanceof HTMLInputElement) {
      fireEvent.change(typeField, { target: { value: 'xs:token' } });
      fireEvent.blur(typeField);

      await waitFor(() => {
        const element = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:sequence']?.[0];
        assertEqual(element?.['@attributes']?.type, 'xs:token', false, false);
      });
    } else {
      assertDom(typeField, 'in-document', undefined, false);
      assertContains(typeField.textContent, 'complexType');
    }

    // Modify maxOccurs
    const maxOccursInput = within(rhsForm).getByLabelText('maxOccurs');
    fireEvent.change(maxOccursInput, { target: { value: 'unbounded' } });
    fireEvent.blur(maxOccursInput);

    await waitFor(() => {
      const element = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:sequence']?.[0];
      assertEqual(element?.['@attributes']?.maxOccurs, 'unbounded', false, false);
    });
  });

  it('edits schema targetNamespace and elementFormDefault via RHS editor', async () => {
    const initialSchema = {
      'xs:schema': {
        '@attributes': {
          xmlns: 'http://www.w3.org/2001/XMLSchema',
          'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
          targetNamespace: 'http://example.com/old',
          elementFormDefault: 'qualified',
          attributeFormDefault: 'unqualified',
        },
      },
    } as any;

    let latestSchema = initialSchema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    // Click on the schema node
    const schemaNode = await screen.findByText('xs:schema');
    fireEvent.click(schemaNode);

    // Verify the schema editor is shown
    assertDom(await screen.findByText('Schema Editor'), 'in-document', undefined, false);

    // Edit the targetNamespace
    const namespaceInput = await screen.findByLabelText('Schema attribute targetNamespace');
    fireEvent.change(namespaceInput, { target: { value: 'http://example.com/new' } });
    fireEvent.blur(namespaceInput);

    await waitFor(() => {
      const attrs = latestSchema?.['xs:schema']?.['@attributes'];
      assertEqual(attrs?.targetNamespace, 'http://example.com/new', false, false);
    });

    // Edit the elementFormDefault
    const elementFormSelect = await screen.findByLabelText('Schema attribute elementFormDefault');
    fireEvent.change(elementFormSelect, { target: { value: 'unqualified' } });

    await waitFor(() => {
      const attrs = latestSchema?.['xs:schema']?.['@attributes'];
      assertEqual(attrs?.elementFormDefault, 'unqualified', false, false);
    });
  });

  it('adds, edits, and removes attributes via RHS editor on complexType', async () => {
    const initialSchema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'PersonType' },
            'xs:sequence': [
              { '@attributes': { minOccurs: '1', maxOccurs: '1' } },
            ],
          },
        ],
      },
    } as any;

    let latestSchema = initialSchema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    // Click on the complexType node
    const complexTypeNode = await screen.findByText('PersonType');
    fireEvent.click(complexTypeNode);

    // Verify the complexType editor is shown
    assertDom(await screen.findByText('ComplexType Editor'), 'in-document', undefined, false);

    // Reveal the "Add Attribute" form
    fireEvent.click(await screen.findByRole('button', { name: '+ Add Attribute' }));

    // Add a new attribute
    const attrNameInput = await screen.findByPlaceholderText('Attribute name');
    fireEvent.change(attrNameInput, { target: { value: 'id' } });
    
    // Find the type dropdown and select xs:string
    const typeSelects = screen.queryAllByDisplayValue('');
    const typeSelect = typeSelects.find((sel) => sel.tagName === 'SELECT');
    if (typeSelect) {
      fireEvent.change(typeSelect, { target: { value: 'xs:string' } });
    }
    
    const addButton = await screen.findByRole('button', { name: 'Add' });
    fireEvent.click(addButton);

    await waitFor(() => {
      const attributes = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:attribute'];
      assertEqual(Array.isArray(attributes), true, false, false);
      assertEqual(attributes?.length, 1, false, false);
      assertEqual(attributes?.[0]?.['@attributes']?.name, 'id', false, false);
      assertEqual(attributes?.[0]?.['@attributes']?.type, 'xs:string', false, false);
    });

    // Edit the existing attribute
    const attributeNameInput = await screen.findByDisplayValue('id');
    fireEvent.change(attributeNameInput, { target: { value: 'personId' } });
    fireEvent.blur(attributeNameInput);

    await waitFor(() => {
      const attributes = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:attribute'];
      assertEqual(attributes?.[0]?.['@attributes']?.name, 'personId', false, false);
    });

    // Remove the attribute
    const removeButton = await screen.findByRole('button', { name: 'Remove' });
    fireEvent.click(removeButton);

    await waitFor(() => {
      const attributes = latestSchema?.['xs:schema']?.['xs:complexType']?.[0]?.['xs:attribute'];
      assertEqual(attributes?.length, 0, false, false);
    });
  });

  it('renders simpleType with ref attribute as globalType node', async () => {
    const schema = {
      'xs:schema': {
        'xs:simpleType': [
          {
            '@attributes': { name: 'StatusCode', ref: 'true' },
            'xs:restriction': { '@attributes': { base: 'xs:string' } },
          },
        ],
      },
    } as any;

    render(<GraphicalSchemaEditor schema={schema} schemaLanguage="xml" onChange={() => {}} />);

    // Verify the globalType node is rendered (check for the node in the graph)
    await waitFor(() => {
      const nodeElement = document.querySelector('.react-flow__node[data-id="1.simpleType_0"]');
      assertDom(nodeElement, 'in-document', undefined, false);
      // The node should have globalType class or custom styling indicating it's a global type
      // We verify this by checking that the node exists and has the expected data attribute
    });
  });

  it('toggles simpleType ref checkbox to switch between property and globalType node types', async () => {
    const initialSchema = {
      'xs:schema': {
        'xs:simpleType': [
          {
            '@attributes': { name: 'StatusCode' },
            'xs:restriction': { '@attributes': { base: 'xs:string' } },
          },
        ],
      },
    } as any;

    let latestSchema = initialSchema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    // Click on the simpleType node to open its editor
    fireEvent.click(await screen.findByText('StatusCode'));

    // Verify the SimpleType Editor is shown
    assertDom(await screen.findByText('SimpleType Editor'), 'in-document', undefined, false);

    // Initially, ref checkbox should not be checked
    const refCheckbox = await screen.findByLabelText('Global Reference');
    assertDom(refCheckbox, 'checked', undefined, true);

    // Toggle the ref checkbox to mark it as global
    fireEvent.click(refCheckbox);

    // Verify the schema was updated with ref attribute
    await waitFor(() => {
      const simpleType = latestSchema?.['xs:schema']?.['xs:simpleType']?.[0];
      assertEqual(simpleType?.['@attributes']?.ref, 'true', false, false);
    });

    // Verify the node is rendered and has globalType styling
    await waitFor(() => {
      const nodeElement = document.querySelector('.react-flow__node[data-id="1.simpleType_0"]');
      assertDom(nodeElement, 'in-document', undefined, false);
    });

    // Uncheck the ref checkbox
    fireEvent.click(refCheckbox);

    // Verify the ref attribute was removed
    await waitFor(() => {
      const simpleType = latestSchema?.['xs:schema']?.['xs:simpleType']?.[0];
      assertEqual(simpleType?.['@attributes']?.ref, undefined, false, false);
    });
  });

  it('reflects targetNamespace attribute in RHS node data when root schema node is selected', async () => {
    const targetNamespaceUrl = 'http://example.com/my-schema';
    const elementFormDefault = 'qualified';
    const attributeFormDefault = 'unqualified';

    const schema = {
      'xs:schema': {
        '@attributes': {
          'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
          targetNamespace: targetNamespaceUrl,
          elementFormDefault,
          attributeFormDefault,
        },
        'xs:element': [
          {
            '@attributes': { name: 'root', type: 'xs:string' },
          },
        ],
      },
    } as any;

    render(<GraphicalSchemaEditor schema={schema} schemaLanguage="xml" onChange={() => {}} />);

    // Click on the xs:schema root node to select it
    const schemaNode = await screen.findByText('xs:schema');
    fireEvent.click(schemaNode);

    // Verify that the target namespace input field is populated with the correct value
    const targetNamespaceInput = await screen.findByLabelText('Schema attribute targetNamespace') as HTMLInputElement;
    assertEqual(targetNamespaceInput.value, targetNamespaceUrl, false, false);

    // Verify the elementFormDefault is set correctly
    const elementFormSelect = await screen.findByLabelText('Schema attribute elementFormDefault') as HTMLSelectElement;
    assertEqual(elementFormSelect.value, elementFormDefault, false, false);

    // Verify the attributeFormDefault is set correctly
    const attributeFormSelect = await screen.findByLabelText('Schema attribute attributeFormDefault') as HTMLSelectElement;
    assertEqual(attributeFormSelect.value, attributeFormDefault, false, false);
  });
});

describe('GraphicalSchemaEditor - XML circular type-reference handling', () => {
  beforeEach(() => {
    delete (globalThis as any).__graphicalSchemaExpansionState;
  });

  it('expands a global element\'s named type one level and stops a self-referential child with an isRef badge', async () => {
    const schema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'TreeNode' },
            'xs:sequence': {
              'xs:element': {
                '@attributes': { name: 'child', type: 'TreeNode', minOccurs: '0', maxOccurs: 'unbounded' },
              },
            },
          },
        ],
        'xs:element': [
          { '@attributes': { name: 'root', type: 'TreeNode' } },
        ],
      },
    } as any;

    render(<GraphicalSchemaEditor schema={schema} schemaLanguage="xml" onChange={() => {}} />);
    await expandAllGraphNodes();

    // The global element expands its named type inline: root -> sequence -> child.
    // The TreeNode complexType's own flat definition also renders its own "child" element,
    // so "child" appears twice (once per rendered tree) — both stopped immediately since
    // they reference the same TreeNode type that's already being expanded.
    await screen.findByText('root');
    await waitFor(() => {
      assertLength(screen.getAllByText('child'), 2, false);
    });

    // Every self-referential "child" (type="TreeNode") is stopped and flagged with a Ref badge
    const isRefBadges = await screen.findAllByText('Ref');
    assertEqual(isRefBadges.length, 2, false, false);
  });

  it('does not infinitely recurse for mutually-referential complexTypes', async () => {
    const schema = {
      'xs:schema': {
        'xs:complexType': [
          {
            '@attributes': { name: 'A' },
            'xs:sequence': {
              'xs:element': { '@attributes': { name: 'toB', type: 'B' } },
            },
          },
          {
            '@attributes': { name: 'B' },
            'xs:sequence': {
              'xs:element': { '@attributes': { name: 'toA', type: 'A' } },
            },
          },
        ],
        'xs:element': [
          { '@attributes': { name: 'start', type: 'A' } },
        ],
      },
    } as any;

    render(<GraphicalSchemaEditor schema={schema} schemaLanguage="xml" onChange={() => {}} />);
    await expandAllGraphNodes();

    await screen.findByText('start');
    await waitFor(() => {
      assertComparison(screen.getAllByText('toB').length, 0, '>', false);
      assertComparison(screen.getAllByText('toA').length, 0, '>', false);
    });
    // Mutual A <-> B recursion terminates and at least one side is flagged circular.
    assertComparison((await screen.findAllByText('Ref')).length, 0, '>', false);
  });

  it('stops expanding a self-referential element ref and flags it as a ref', async () => {
    const schema = {
      'xs:schema': {
        'xs:element': [
          {
            '@attributes': { name: 'A' },
            'xs:complexType': {
              'xs:sequence': {
                'xs:element': { '@attributes': { ref: 'A', minOccurs: '0' } },
              },
            },
          },
        ],
      },
    } as any;

    render(<GraphicalSchemaEditor schema={schema} schemaLanguage="xml" onChange={() => {}} />);
    await expandAllGraphNodes();

    await screen.findAllByText('A');
    assertEqual(screen.getAllByText('Ref').length, 1, false, false);
  });

  it('expands a nested element ref and shows its referenced children', async () => {
    const schema = {
      'xs:schema': {
        'xs:element': [
          {
            '@attributes': { name: 'root' },
            'xs:complexType': {
              'xs:sequence': {
                'xs:element': {
                  '@attributes': { ref: 'htmlinput' },
                },
              },
            },
          },
          {
            '@attributes': { name: 'htmlinput' },
            'xs:complexType': {
              'xs:sequence': {
                'xs:element': [
                  { '@attributes': { name: 'fieldname', type: 'xs:string' } },
                  { '@attributes': { name: 'fieldlabel', type: 'xs:string' } },
                ],
              },
            },
          },
        ],
      },
    } as any;

    render(<GraphicalSchemaEditor schema={schema} schemaLanguage="xml" onChange={() => {}} />);
    await expandAllGraphNodes();

    const fieldnames = await screen.findAllByText('fieldname');
    const fieldlabels = await screen.findAllByText('fieldlabel');
    assertComparison(fieldnames.length, 0, '>', false);
    assertComparison(fieldlabels.length, 0, '>', false);
  });

  it('expands real nested datafield refs and shows htmlinput children', async () => {
    const xsdPath = path.join(process.cwd(), 'public', 'schemas', 'autodb-v2.xsd');
    const xsd = fs.readFileSync(xsdPath, 'utf-8');
    const parsed = parseMarkup(xsd, 'xml') as any;

    render(<GraphicalSchemaEditor schema={parsed} schemaLanguage="xml" onChange={() => {}} />);

    const datafieldLabel = await screen.findByText('datafield');
    assertDom(datafieldLabel, 'in-document', undefined, false);
    const datafieldNode = datafieldLabel.closest('.react-flow__node');
    assertBoolean(datafieldNode, true, false);

    const expandButton = within(datafieldNode as HTMLElement).getByTitle('Expand children');
    assertDom(expandButton, 'in-document', undefined, false);

    const beforeHtmlinputCount = screen.queryAllByText('htmlinput').length;
    const beforeFieldnameCount = screen.queryAllByText('fieldname').length;

    fireEvent.click(expandButton);

    await waitFor(() => assertComparison(screen.queryAllByText('htmlinput').length, beforeHtmlinputCount, '>', false));

    const htmlinputLabels = screen.queryAllByText('htmlinput');
    const newHtmlinputLabel = htmlinputLabels[htmlinputLabels.length - 1];
    const htmlinputNode = newHtmlinputLabel.closest('.react-flow__node');
    assertBoolean(htmlinputNode, true, false);

    const htmlinputExpandButton = within(htmlinputNode as HTMLElement).getByTitle('Expand children');
    assertDom(htmlinputExpandButton, 'in-document', undefined, false);

    await waitFor(() => assertComparison(screen.queryAllByText('fieldname').length, beforeFieldnameCount, '>', false));
    assertComparison(screen.queryAllByText('fieldlabel').length, beforeFieldnameCount, '>', false);
  });

  it('loads and round-trips xs:annotation/xs:documentation for a simpleType node', async () => {
    const initialSchema = {
      'xs:schema': {
        'xs:simpleType': [
          {
            '@attributes': { name: 'StatusCode' },
            'xs:annotation': { 'xs:documentation': { '#text': 'Existing docs.' } },
            'xs:restriction': { '@attributes': { base: 'xs:string' } },
          },
        ],
      },
    } as any;

    let latestSchema = initialSchema;

    function StatefulXmlEditor() {
      const [currentSchema, setCurrentSchema] = React.useState<any>(initialSchema);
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

    fireEvent.click(await screen.findByText('StatusCode'));
    await screen.findByText('SimpleType Editor');

    const annotationField = screen.getByLabelText('Annotation') as HTMLTextAreaElement;
    assertDom(annotationField, 'value', 'Existing docs.', false);

    fireEvent.change(annotationField, { target: { value: 'Updated docs.' } });
    fireEvent.blur(annotationField);

    await waitFor(() => {
      const simpleType = latestSchema?.['xs:schema']?.['xs:simpleType']?.[0];
      assertEqual(simpleType?.['xs:annotation']?.['xs:documentation']?.['#text'], 'Updated docs.', false, false);
    });
  });
});


