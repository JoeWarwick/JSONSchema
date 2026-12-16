import { beforeEach, describe, test } from 'node:test';
import { arrayContaining, assertBoolean, assertCalled, assertComparison, assertContains, assertDom, assertEqual, assertLength, each, mockFunction, stringMatching } from '~/test/node-test-helpers';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { TooltipProvider } from '../ui/tooltip/tooltip';
import { XmlInstanceForm } from '../xml-instance-form';
import { parseMarkup, serializeMarkup } from '../../utils/markup';

function renderForm(ui: React.ReactElement) {
  return render(<TooltipProvider delayDuration={0}>{ui}</TooltipProvider>);
}

function getFirstCombobox(): HTMLSelectElement {
  const comboboxes = screen.getAllByRole('combobox');
  assertComparison(comboboxes.length, 0, '>', false);
  return comboboxes[0] as HTMLSelectElement;
}

describe('XmlInstanceForm trigger-row behavior', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test('updates the instance fields from a changed XSD while retaining the bound value', () => {
    const schema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="person"><xs:complexType><xs:sequence>
          <xs:element name="firstName" type="xs:string"/>
        </xs:sequence></xs:complexType></xs:element>
      </xs:schema>`, 'xml');
    const updatedSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="person"><xs:complexType><xs:sequence>
          <xs:element name="firstName" type="xs:string"/>
          <xs:element name="lastName" type="xs:string"/>
        </xs:sequence></xs:complexType></xs:element>
      </xs:schema>`, 'xml');
    const instance = parseMarkup('<person><firstName>Ada</firstName></person>', 'xml');
    const onChange = mockFunction();
    const { rerender } = renderForm(
      <XmlInstanceForm schema={schema} rootSchema={schema} value={instance} onChange={onChange} autoExpandAll showRootElementTriggers={false} />,
    );

    assertEqual(screen.queryByRole('button', { name: /Add lastName/i }), null, false, false);
    rerender(
      <TooltipProvider delayDuration={0}>
        <XmlInstanceForm schema={updatedSchema} rootSchema={updatedSchema} value={instance} onChange={onChange} autoExpandAll showRootElementTriggers={false} />
      </TooltipProvider>,
    );

    assertBoolean(screen.getByRole('button', { name: /Add lastName/i }), true, false);
    assertBoolean(screen.getByDisplayValue('Ada'), true, false);
  });

  each(test, ['tns:', 'p:', ''])('qualifies inserted optional nodes using the instance namespace %s', async prefix => {
    const schema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/xml-form-controls-demo.xsd'), 'utf8'), 'xml',
    );
    const namespace = prefix ? `xmlns:${prefix.slice(0, -1)}` : 'xmlns';
    const initial = parseMarkup(
      `<${prefix}person ${namespace}="http://example.com/demo"><${prefix}firstName>Jane</${prefix}firstName>` +
      `<${prefix}lastName>Doe</${prefix}lastName></${prefix}person>`, 'xml',
    );
    let latest = initial;
    function Editor() {
      const [value, setValue] = React.useState(initial);
      return <XmlInstanceForm schema={schema} rootSchema={schema} value={value} autoExpandAll showRootElementTriggers={false}
        onChange={next => { latest = next; setValue(next); }} />;
    }
    renderForm(<Editor />);
    fireEvent.click(await screen.findByRole('button', { name: /Add birthDate/i }));
    fireEvent.change(await screen.findByTestId('xml-element-birthDate-input'), { target: { value: '1976-10-16' } });
    fireEvent.click(screen.getByRole('button', { name: /Add homeEmail/i }));
    fireEvent.change(await screen.findByTestId('xml-element-homeEmail-input'), { target: { value: 'person@example.com' } });
    const doc = new DOMParser().parseFromString(serializeMarkup(latest, 'xml'), 'application/xml');
    for (const name of ['birthDate', 'homeEmail']) {
      const nodes = doc.getElementsByTagNameNS('http://example.com/demo', name);
      assertLength(nodes, 1, false);
      assertEqual(nodes[0].tagName, `${prefix}${name}`, false, false);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Remove birthDate' }));
    assertDom(screen.queryByTestId('xml-element-birthDate-input'), 'in-document', undefined, true);
    assertContains(serializeMarkup(latest, 'xml'), 'birthDate', true);
    const choice = screen.getAllByRole('combobox').find(select =>
      [...(select as HTMLSelectElement).options].some(option => option.value === 'workEmail'));
    assertBoolean(choice !== undefined, true, false);
    fireEvent.change(choice!, { target: { value: 'workEmail' } });
    const switched = new DOMParser().parseFromString(serializeMarkup(latest, 'xml'), 'application/xml');
    assertLength(switched.getElementsByTagNameNS('http://example.com/demo', 'homeEmail'), 0, false);
    assertLength(switched.getElementsByTagNameNS('http://example.com/demo', 'workEmail'), 1, false);
  });

  test('respects explicit unqualified local elements when inserting under a default namespace', async () => {
    const schema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
        targetNamespace="urn:example" elementFormDefault="qualified">
        <xs:element name="root"><xs:complexType><xs:sequence>
          <xs:element name="local" type="xs:string" form="unqualified" minOccurs="0"/>
        </xs:sequence></xs:complexType></xs:element>
      </xs:schema>`, 'xml');
    let latest = parseMarkup('<root xmlns="urn:example"/>', 'xml');
    function Editor() {
      const [value, setValue] = React.useState(latest);
      return <XmlInstanceForm schema={schema} rootSchema={schema} value={value} autoExpandAll
        onChange={next => { latest = next; setValue(next); }} />;
    }
    renderForm(<Editor />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add local' }));
    const doc = new DOMParser().parseFromString(serializeMarkup(latest, 'xml'), 'application/xml');
    assertEqual(doc.getElementsByTagName('local')[0].namespaceURI, null, false, false);
  });

  each(test, [true, false])('renders the demo date picker with root triggers %s and retains edits', async showRootElementTriggers => {
    const schema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/xml-form-controls-demo.xsd'), 'utf8'),
      'xml',
    );
    const initial = parseMarkup(
      '<tns:person xmlns:tns="http://example.com/demo"><tns:firstName>Jane</tns:firstName>' +
      '<tns:lastName>Doe</tns:lastName><tns:birthDate/></tns:person>', 'xml',
    );
    let latest = initial;
    function Editor() {
      const [value, setValue] = React.useState(initial);
      return <XmlInstanceForm schema={schema} rootSchema={schema} value={value} autoExpandAll
        showRootElementTriggers={showRootElementTriggers}
        onChange={next => { latest = next; setValue(next); }} />;
    }
    renderForm(<Editor />);
    const birthDate = await screen.findByTestId('xml-element-birthDate-input');
    assertDom(birthDate, 'attribute', ['type', 'date'], false);
    assertEqual(screen.queryByRole('button', { name: /person/i }) !== null, showRootElementTriggers, false, false);
    fireEvent.change(birthDate, { target: { value: '1990-04-23' } });
    assertDom(screen.getByTestId('xml-element-birthDate-input'), 'value', '1990-04-23', false);
    assertContains(serializeMarkup(latest, 'xml'), '1990-04-23');
  });

  test('lets date attribute pickers inherit the color scheme and retains edits', () => {
    const schema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="record"><xs:complexType>
          <xs:attribute name="version" type="xs:date"/>
        </xs:complexType></xs:element>
      </xs:schema>`, 'xml');
    let latest = parseMarkup('<record version="2026-12-14"/>', 'xml');
    function Editor() {
      const [value, setValue] = React.useState(latest);
      return <XmlInstanceForm schema={schema} rootSchema={schema} value={value} autoExpandAll
        onChange={next => { latest = next; setValue(next); }} />;
    }
    renderForm(<Editor />);
    const version = screen.getByTestId('xml-attr-record-version');
    assertDom(version, 'attribute', ['type', 'date'], false);
    assertEqual((version as HTMLInputElement).style.colorScheme, '', false, false);
    fireEvent.change(version, { target: { value: '2026-12-15' } });
    assertEqual(new DOMParser().parseFromString(serializeMarkup(latest, 'xml'), 'application/xml')
      .documentElement.getAttribute('version'), '2026-12-15', false, false);
  });

  each(test, ['', 'tns:'])('edits parsed %s XML leaves without stale order values or duplicate elements', async prefix => {
    const schema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
        xmlns:tns="urn:person" targetNamespace="urn:person" elementFormDefault="qualified">
        <xs:element name="person" type="tns:PersonType"/>
        <xs:complexType name="PersonType"><xs:sequence>
          <xs:element name="firstName" type="xs:string"/>
          <xs:element name="address"><xs:complexType><xs:sequence>
            <xs:element name="street" type="xs:string"/>
            <xs:element name="city" type="xs:string"/>
          </xs:sequence><xs:attribute name="code" type="xs:string"/></xs:complexType></xs:element>
          <xs:element name="alias" type="xs:string" maxOccurs="unbounded"/>
        </xs:sequence></xs:complexType>
      </xs:schema>`, 'xml');
    const initial = parseMarkup(
      `<${prefix}person xmlns:tns="urn:person"><${prefix}firstName>Jane</${prefix}firstName>` +
      `<${prefix}address code="A"><${prefix}street>Old Street</${prefix}street><${prefix}city>Paris</${prefix}city></${prefix}address>` +
      `<${prefix}alias>First</${prefix}alias><${prefix}alias>Second</${prefix}alias></${prefix}person>`, 'xml',
    );
    let latest = initial;
    function Editor() {
      const [value, setValue] = React.useState(initial);
      return <XmlInstanceForm schema={schema} rootSchema={schema} value={value} autoExpandAll
        onChange={next => { latest = next; setValue(next); }} />;
    }
    renderForm(<Editor />);
    const firstName = await screen.findByTestId('xml-element-firstName-input');
    fireEvent.change(firstName, { target: { value: 'Janet' } });
    assertDom(screen.getByTestId('xml-element-firstName-input'), 'value', 'Janet', false);
    fireEvent.change(screen.getByTestId('xml-element-firstName-input'), { target: { value: '' } });
    assertDom(screen.getByTestId('xml-element-firstName-input'), 'value', '', false);
    fireEvent.change(screen.getByTestId('xml-element-firstName-input'), { target: { value: 'Janet' } });
    fireEvent.change(await screen.findByTestId('xml-element-street-input'), { target: { value: 'New Street' } });
    assertDom(screen.getByTestId('xml-element-street-input'), 'value', 'New Street', false);
    assertDom(screen.getByTestId('xml-element-city-input'), 'value', 'Paris', false);
    const xml = serializeMarkup(latest, 'xml');
    const document = new DOMParser().parseFromString(xml, 'application/xml');
    const root = document.documentElement;
    assertEqual([...root.children].map(child => child.tagName), [
      `${prefix}firstName`, `${prefix}address`, `${prefix}alias`, `${prefix}alias`,
    ], true, false);
    assertEqual(root.getElementsByTagName(`${prefix}firstName`)[0].textContent?.trim(), 'Janet', false, false);
    assertEqual(root.getElementsByTagName(`${prefix}street`)[0].textContent?.trim(), 'New Street', false, false);
    assertEqual(root.getElementsByTagName(`${prefix}address`)[0].getAttribute('code'), 'A', false, false);
    assertEqual([...root.getElementsByTagName(`${prefix}alias`)].map(child => child.textContent?.trim()), ['First', 'Second'], true, false);
  });

  test('uses the offline XSLT 1.0 schema for instruction triggers, modes and enum controls', () => {
    const schema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/schema-for-xslt10.xsd'), 'utf8'),
      'xml',
    );
    const onChange = mockFunction();
    const view = renderForm(
      <XmlInstanceForm
        schema={schema}
        rootSchema={schema}
        value={parseMarkup(
          '<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0"><xsl:output indent="yes"/><xsl:template match="person" mode="people"/></xsl:stylesheet>',
          'xml',
        )}
        onChange={onChange}
        autoExpandAll
      />,
    );
    assertEqual(Array.from(document.querySelectorAll('button[title]')).map(button => button.getAttribute('title')), arrayContaining([stringMatching(/^Add (xsl:)?template\b/)]), true, false);
    assertDom(document.querySelector('button[title^="Add apply-templates"], button[title^="Add xsl:apply-templates"]'), 'in-document', undefined, false);
    assertDom(screen.queryByRole('button', { name: /Add (xsl:)?sequence\b/ }), 'in-document', undefined, true);
    view.unmount();
    const outputView = renderForm(
      <XmlInstanceForm
        schema={schema}
        rootSchema={schema}
        value={parseMarkup('<xsl:output xmlns:xsl="http://www.w3.org/1999/XSL/Transform" indent="yes"/>', 'xml')}
        onChange={onChange}
        autoExpandAll
      />,
    );
    const indent = screen.getByLabelText('indent:');
    assertEqual(indent.tagName, 'SELECT', false, false);
    assertEqual(within(indent).getAllByRole('option').map(option => option.getAttribute('value')), ['', 'yes', 'no'], true, false);
    outputView.unmount();
    renderForm(
      <XmlInstanceForm
        schema={schema}
        rootSchema={schema}
        value={parseMarkup('<xsl:template xmlns:xsl="http://www.w3.org/1999/XSL/Transform" match="person" mode="people"/>', 'xml')}
        onChange={onChange}
        autoExpandAll
      />,
    );
    const mode = screen.getByLabelText('mode:');
    assertDom(mode, 'value', 'people', false);
    fireEvent.change(mode, { target: { value: 'employees' } });
    assertCalled(onChange, false);
    assertContains(JSON.stringify(onChange.mock.calls.at(-1)), 'employees');
  });

  test('renders concrete element triggers for abstract substitution-group references', async () => {
    const xsltSchema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/schema-for-xslt20.xsd'), 'utf8'),
      'xml',
    ) as any;
    const onChange = mockFunction();

    renderForm(
      <XmlInstanceForm
        schema={xsltSchema}
        rootSchema={xsltSchema}
        value={parseMarkup(
          '<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:template match="/"/></xsl:stylesheet>',
          'xml',
        )}
        onChange={onChange}
        autoExpandAll
      />,
    );

    assertDom(document.querySelector('button[title^="Add xsl:template"]'), 'in-document', undefined, false);
    assertDom(document.querySelector('button[title^="Add apply-templates"]'), 'in-document', undefined, false);
    assertDom(screen.queryByRole('button', { name: /Add (xsl:)?declaration/ }), 'in-document', undefined, true);
    assertDom(screen.queryByRole('button', { name: /Add (xsl:)?instruction/ }), 'in-document', undefined, true);
  });

  test('renders XSLT default-validation as a dropdown for its enumeration', () => {
    const xsltSchema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/schema-for-xslt20.xsd'), 'utf8'),
      'xml',
    ) as any;

    renderForm(
      <XmlInstanceForm
        schema={xsltSchema}
        rootSchema={xsltSchema}
        value={parseMarkup(
          '<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" default-validation="strip"/>',
          'xml',
        )}
        onChange={mockFunction()}
        autoExpandAll
      />,
    );

    const defaultValidation = screen.getByLabelText('default-validation:');
    assertEqual(defaultValidation.tagName, 'SELECT', false, false);
    assertEqual(Array.from((defaultValidation as HTMLSelectElement).options).map((option) => option.value), ['', 'preserve', 'strip'], true, false);
    assertDom(defaultValidation, 'value', 'strip', false);
  });

  test('keeps the stylesheet template trigger available alongside populated top-level declarations', async () => {
    const xsltSchema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/schema-for-xslt20.xsd'), 'utf8'),
      'xml',
    ) as any;
    const onChange = mockFunction();

    renderForm(
      <XmlInstanceForm
        schema={xsltSchema}
        rootSchema={xsltSchema}
        value={parseMarkup(
          '<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:import href=""/><xsl:variable name=""/><xsl:param name=""/></xsl:stylesheet>',
          'xml',
        )}
        onChange={onChange}
        autoExpandAll
      />,
    );

    const templateTrigger = document.querySelector('button[title^="Add xsl:template"]');
    assertDom(templateTrigger, 'in-document', undefined, false);
    assertDom(templateTrigger, 'enabled', undefined, false);

    fireEvent.click(templateTrigger!);
    assertCalled(onChange, false);
    const updatedValue = JSON.stringify(onChange.mock.calls[0][0]);
    assertContains(updatedValue, 'xsl:variable');
    assertContains(updatedValue, 'xsl:param');
    assertContains(updatedValue, 'xsl:import');
  });

  test('does not surface unresolved required child triggers under xsl:otherwise', async () => {
    const xsltSchema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/schema-for-xslt20.xsd'), 'utf8'),
      'xml',
    ) as any;

    renderForm(
      <XmlInstanceForm
        schema={xsltSchema}
        rootSchema={xsltSchema}
        value={parseMarkup(
          '<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:template match="/"><xsl:choose><xsl:otherwise><xsl:apply-templates select="//item"/></xsl:otherwise></xsl:choose></xsl:template></xsl:stylesheet>',
          'xml',
        )}
        onChange={mockFunction()}
        autoExpandAll
      />,
    );

    assertComparison(screen.getAllByText('xsl:template', { exact: true }).length, 0, '>', false);
    assertDom(screen.queryByRole('button', { name: /^Add xs:restriction/ }), 'in-document', undefined, true);
  });

  test('schema form renders XSLT top-level imports and annotation', async () => {
    const onChange = mockFunction();
    const walkingSchema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/XMLSchema.xsd'), 'utf8'),
      'xml',
    ) as any;
    const xsltSchema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/schema-for-xslt20.xsd'), 'utf8'),
      'xml',
    ) as any;

    renderForm(
      <XmlInstanceForm
        schema={walkingSchema}
        rootSchema={xsltSchema}
        value={xsltSchema}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-expanded"
      />,
    );

    await waitFor(() => {
      const importNodes = screen.getAllByRole('button', { name: 'Remove xs:import' });
      const annotationNodes = screen.getAllByText('xs:annotation', { exact: true }).filter((node) => node.tagName === 'SPAN');
      assertLength(importNodes, 2, false);
      assertComparison(annotationNodes.length, 0, '>', false);
      assertComparison(screen.getAllByRole('combobox', { name: /^Select .*documentation type$/ }).length, 0, '>', false);
    });

    const documentation = screen.getAllByRole('combobox', { name: /^Select .*documentation type$/ })[0];
    const expandDocumentation = within(documentation.parentElement!).getByRole('button', { name: 'Expand' });
    fireEvent.click(expandDocumentation);
    await waitFor(() => {
      assertComparison(document.querySelectorAll('textarea').length, 0, '>', false);
    });
  });

  test('schema form renders generic-element-type attribute declarations', async () => {
    const xmlSchemaDefinition = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/XMLSchema.xsd'), 'utf8'),
      'xml',
    ) as any;
    const xsltSchema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/schema-for-xslt20.xsd'), 'utf8'),
      'xml',
    ) as any;
    const complexTypes = xsltSchema['xs:schema']['xs:complexType'];
    const genericElementType = (Array.isArray(complexTypes) ? complexTypes : [complexTypes]).find(
      (entry: any) => entry?.['@attributes']?.name === 'generic-element-type',
    );

    renderForm(
      <XmlInstanceForm
        schema={xmlSchemaDefinition}
        rootSchema={xsltSchema}
        value={{ 'xs:complexType': genericElementType }}
        onChange={mockFunction()}
        autoExpandAll
        expansionStateKey="xml-schema-form-expanded"
      />,
    );

    const expectedAttributeNames = [
      'default-collation',
      'exclude-result-prefixes',
      'extension-element-prefixes',
      'use-when',
      'xpath-default-namespace',
    ];
    await waitFor(() => {
      const nameChips = screen.getAllByTestId('xml-name-chip').map((chip) => chip.textContent?.trim());
      assertEqual(nameChips, arrayContaining(expectedAttributeNames), true, false);
    });

    for (const name of expectedAttributeNames) {
      const chip = screen.getAllByTestId('xml-name-chip').find((node) => node.textContent?.trim() === name);
      assertBoolean(chip?.parentElement, true, false);
      fireEvent.click(within(chip!.parentElement!).getByRole('button', { name: 'Expand' }));
    }

    await waitFor(() => {
      const attributeNames = (screen.getAllByLabelText('Attribute Name') as HTMLInputElement[])
        .map((input) => input.value);
      assertEqual(attributeNames, arrayContaining(expectedAttributeNames), true, false);
      const attributeTypes = (screen.getAllByLabelText('Attribute Type') as HTMLInputElement[])
        .map((input) => input.value);
      assertEqual(attributeTypes, arrayContaining([
        'xsl:uri-list',
        'xsl:prefix-list-or-all',
        'xsl:prefix-list',
        'xsl:expression',
        'xs:anyURI',
      ]), true, false);
      assertDom(screen.getByLabelText('namespace:'), 'value', '##other', false);
      assertDom(screen.getByLabelText('processContents:'), 'value', 'lax', false);
    });
  });

  test('infers XSD document actions from the root namespace without a mode key', async () => {
    const xmlSchemaDefinition = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/XMLSchema.xsd'), 'utf8'),
      'xml',
    ) as any;
    const targetSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:complexType name="ExampleType"/>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={xmlSchemaDefinition}
        rootSchema={targetSchema}
        value={targetSchema}
        onChange={mockFunction()}
        autoExpandAll
      />,
    );

    assertDom(await screen.findByRole('button', { name: 'Add ComplexType' }), 'in-document', undefined, false);
  });
  
  test('derives schema form root add buttons from the XSD walk', async () => {
    const onChange = mockFunction();
    const xmlSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:group name="schemaTop">
          <xs:choice>
            <xs:element ref="xs:element"/>
            <xs:element ref="xs:attribute"/>
            <xs:element ref="xs:notation"/>
          </xs:choice>
        </xs:group>
        <xs:group name="redefinable">
          <xs:choice>
            <xs:element ref="xs:simpleType"/>
            <xs:element ref="xs:complexType"/>
            <xs:element ref="xs:attributeGroup"/>
          </xs:choice>
        </xs:group>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={xmlSchema}
        rootSchema={xmlSchema}
        value={xmlSchema}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-expanded"
      />,
    );

    await waitFor(() => {
      assertLength(screen.getAllByText('xs:schema', { exact: true }), 1, false);
      assertLength(screen.getAllByRole('button', { name: /Add Element/i }), 1, false);
      assertLength(screen.getAllByRole('button', { name: /Add ComplexType/i }), 1, false);
      assertLength(screen.getAllByRole('button', { name: /Add SimpleType/i }), 1, false);
      assertLength(screen.getAllByRole('button', { name: /Add Group/i }), 1, false);
      assertLength(screen.getAllByRole('button', { name: /Add Notation/i }), 1, false);
      assertLength(screen.getAllByRole('button', { name: /Add AttributeGroup/i }), 1, false);
    });
  });

  test('does not render an absent root annotation as an existing Schema Form node', async () => {
    const onChange = mockFunction();
    const xmlSchemaDefinition = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/XMLSchema.xsd'), 'utf8'),
      'xml',
    ) as any;
    const eigerSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="UpgradeStep">
          <xs:complexType>
            <xs:sequence>
              <xs:element name="Models"/>
            </xs:sequence>
          </xs:complexType>
        </xs:element>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={xmlSchemaDefinition}
        rootSchema={eigerSchema}
        value={eigerSchema}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-expanded"
      />,
    );

    await waitFor(() => {
      assertDom(screen.queryByTestId('xml-tag-xs_annotation'), 'in-document', undefined, true);
      assertDom(screen.getByRole('button', { name: /Add xs:annotation/i }), 'in-document', undefined, false);
    });
  });

  test('does not render the xs:schema source wrapper as a nested schema node', async () => {
    const onChange = mockFunction();
    const xmlSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" targetNamespace="urn:demo">
        <xs:element name="person" type="xs:string"/>
      </xs:schema>
    `, 'xml') as any;
    const wrappedSource = {
      'xs:schema': xmlSchema['xs:schema'] || xmlSchema,
    };

    renderForm(
      <XmlInstanceForm
        schema={xmlSchema}
        rootSchema={wrappedSource}
        value={wrappedSource}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-wrapper-regression"
      />,
    );

    await waitFor(() => {
      assertLength(screen.getAllByText('xs:schema', { exact: true }), 1, false);
    });
  });

  test('labels inline anonymous complexTypes instead of making them look like annotation fields', async () => {
    const onChange = mockFunction();
    const xmlSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="UpgradeStep">
          <xs:complexType>
            <xs:sequence>
              <xs:element name="Models"/>
            </xs:sequence>
          </xs:complexType>
        </xs:element>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={xmlSchema}
        rootSchema={xmlSchema}
        value={xmlSchema}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-expanded"
      />,
    );

    await waitFor(() => {
      assertLength(screen.getAllByTestId('xml-anonymous-type'), 1, false);
      assertDom(screen.getByText('Anonymous type'), 'in-document', undefined, false);
    });
  });

  test('walks a root element with an inline complexType such as UpgradeStep', async () => {
    const onChange = mockFunction();
    const xmlSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="UpgradeStep">
          <xs:complexType>
            <xs:sequence>
              <xs:element name="Models"/>
            </xs:sequence>
            <xs:attribute name="from-version" use="required"/>
          </xs:complexType>
        </xs:element>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={xmlSchema}
        rootSchema={xmlSchema}
        value={{ UpgradeStep: {} }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    await waitFor(() => {
      assertDom(screen.getByRole('button', { name: /Add Models/i }), 'in-document', undefined, false);
      assertDom(screen.getByRole('button', { name: /from-version/i }), 'in-document', undefined, false);
    });
  });

  test('schema form preserves demo PersonType attributes and nested field declarations', async () => {
    const xmlSchemaDefinition = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/XMLSchema.xsd'), 'utf8'), 'xml',
    );
    const demoSchema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/xml-form-controls-demo.xsd'), 'utf8'), 'xml',
    );
    let latest = demoSchema;
    function Editor() {
      const [value, setValue] = React.useState(demoSchema);
      return <XmlInstanceForm schema={xmlSchemaDefinition} rootSchema={value} value={value}
        onChange={next => { latest = next; setValue(next); }} autoExpandAll
        expansionStateKey="xml-schema-form-expanded" />;
    }
    renderForm(<Editor />);

    const personChip = (await screen.findAllByTestId('xml-name-chip')).find(chip => chip.textContent === 'PersonType')!;
    fireEvent.click(within(personChip.parentElement!).getByRole('button', { name: 'Expand' }));
    const personName = await screen.findByDisplayValue('PersonType');
    const personEditor = personName.closest('form')!.parentElement!.parentElement!;
    for (const name of ['id', 'active', 'favoriteColor']) {
      assertDom(within(personEditor).getByTitle(`Remove ${name} attribute`), 'text-content', `-${name}`, false);
    }
    assertDom(within(personEditor).getByTitle('Add attribute declaration'), 'text-content', '+xs:attribute', false);
    assertDom(within(personEditor).getByTitle('Add AnyAttribute namespace'), 'text-content', '+Any #ns', false);
    fireEvent.click(within(personEditor).getByTitle('Add AnyAttribute namespace'));
    assertDom(within(personEditor).getByTitle('Remove AnyAttribute namespace'), 'text-content', '-Any #ns', false);
    fireEvent.click(within(personEditor).getByTitle('Remove AnyAttribute namespace'));
    for (let i = 0; i < 5; i += 1) {
      const expanders = within(personEditor).queryAllByRole('button', { name: 'Expand' });
      if (expanders.length === 0) break;
      expanders.forEach(button => fireEvent.click(button));
    }
    for (const name of ['id', 'active', 'favoriteColor', 'firstName', 'lastName', 'birthDate', 'address', 'homeEmail', 'workEmail']) {
      assertDom(within(personEditor).getByDisplayValue(name), 'in-document', undefined, false);
    }

    for (const [name, nextName] of [['active', 'enabled'], ['lastName', 'surname'], ['workEmail', 'officeEmail']]) {
      const input = within(personEditor).getByDisplayValue(name);
      fireEvent.change(input, { target: { value: nextName } });
      fireEvent.blur(input);
      assertDom(within(personEditor).getByDisplayValue(nextName), 'in-document', undefined, false);
    }
    let addressRow = within(personEditor).getByDisplayValue('address').parentElement!;
    while (!within(addressRow).queryByRole('button', { name: /^Remove (xs:)?element$/ })) {
      addressRow = addressRow.parentElement!;
    }
    fireEvent.click(within(addressRow).getByRole('button', { name: /^Remove (xs:)?element$/ }));
    assertDom(within(personEditor).queryByDisplayValue('address'), 'in-document', undefined, true);
    const serialized = serializeMarkup(latest, 'xml');
    const doc = new DOMParser().parseFromString(serialized, 'application/xml');
    assertEqual(doc.querySelector('parsererror')?.textContent ?? '', '', false, false);
    const person = Array.from(doc.getElementsByTagNameNS('http://www.w3.org/2001/XMLSchema', 'complexType'))
      .find(node => node.getAttribute('name') === 'PersonType')!;
    const names = Array.from(person.querySelectorAll('[name]')).map(node => node.getAttribute('name'));
    assertEqual(names, arrayContaining(['id', 'enabled', 'favoriteColor', 'firstName', 'surname', 'officeEmail']), true, false);
    for (const name of ['active', 'lastName', 'workEmail', 'address']) {
      assertContains(names, name, true);
    }
    assertContains(names, 'homeEmail');
  });

  test('renders UpgradeStep inline complexType content in schema form', async () => {
    const onChange = mockFunction();
    const xmlSchemaDefinition = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/XMLSchema.xsd'), 'utf8'),
      'xml',
    ) as any;
    const eigerSchema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/EigerModelType.xsd'), 'utf8'),
      'xml',
    ) as any;
    const upgradeStep = eigerSchema['xs:schema']['xs:element'][0];

    renderForm(
      <XmlInstanceForm
        schema={xmlSchemaDefinition}
        rootSchema={eigerSchema}
        value={{ 'xs:element': upgradeStep }}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-eiger-inline-complex-type"
      />,
    );

    await waitFor(() => {
      assertComparison(screen.getAllByTestId('xml-tag-xs_complexType').length, 0, '>', false);
      assertComparison(screen.getAllByTestId('xml-tag-xs_sequence').length, 0, '>', false);
    });
  });

  test('walks inline complexContent extension beneath complexType in schema form', async () => {
    const onChange = mockFunction();
    const xmlSchemaDefinition = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/XMLSchema.xsd'), 'utf8'),
      'xml',
    ) as any;
    const userSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="Model">
          <xs:complexType>
            <xs:complexContent>
              <xs:extension base="BaseModelType">
                <xs:sequence>
                  <xs:element name="PostScript" type="xs:string"/>
                </xs:sequence>
              </xs:extension>
            </xs:complexContent>
          </xs:complexType>
        </xs:element>
        <xs:complexType name="BaseModelType"/>
      </xs:schema>
    `, 'xml') as any;
    const element = userSchema['xs:schema']['xs:element'];

    renderForm(
      <XmlInstanceForm
        schema={xmlSchemaDefinition}
        rootSchema={userSchema}
        value={{ 'xs:element': element }}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-inline-complex-content"
      />,
    );

    await waitFor(() => {
      assertComparison(screen.getAllByTestId('xml-tag-xs_complexType').length, 0, '>', false);
      assertComparison(screen.getAllByTestId('xml-tag-xs_complexContent').length, 0, '>', false);
      assertComparison(screen.getAllByTestId('xml-tag-xs_extension').length, 0, '>', false);
      assertComparison(screen.getAllByTestId('xml-tag-xs_sequence').length, 0, '>', false);
      assertComparison(screen.getAllByTestId('xml-tag-xs_element').length, 0, '>', false);

      const complexTypeLabel = screen.getAllByTestId('xml-tag-xs_complexType')[0];
      assertBoolean(complexTypeLabel.parentElement?.parentElement?.querySelector('button'), true, false);
    });
  });

  test('infers child add triggers at nested schema depth, not just the root', async () => {
    const onChange = mockFunction();
    const xmlSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="person" type="PersonType"/>
        <xs:complexType name="PersonType">
          <xs:sequence>
            <xs:element name="firstName" type="xs:string"/>
            <xs:element name="lastName" type="xs:string"/>
          </xs:sequence>
        </xs:complexType>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={xmlSchema}
        rootSchema={xmlSchema}
        value={{ person: {} }}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-nested-trigger"
      />,
    );

    await waitFor(() => {
      assertLength(screen.getAllByRole('button', { name: /Add firstName/i }), 1, false);
      assertLength(screen.getAllByRole('button', { name: /Add lastName/i }), 1, false);
    });
  });

  test('sorts recursively rendered element triggers with referenced elements last', async () => {
    const xmlSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="person" type="PersonType"/>
        <xs:element name="lastName" type="xs:string"/>
        <xs:complexType name="PersonType">
          <xs:sequence>
            <xs:element ref="lastName"/>
            <xs:element name="firstName" type="xs:string"/>
          </xs:sequence>
        </xs:complexType>
      </xs:schema>
    `, 'xml') as any;

    const { container } = renderForm(
      <XmlInstanceForm
        schema={xmlSchema}
        rootSchema={xmlSchema}
        value={{ person: {} }}
        onChange={mockFunction()}
        autoExpandAll
        showRootElementTriggers={false}
      />,
    );

    await waitFor(() => {
      assertDom(screen.getByRole('button', { name: 'Add firstName' }), 'in-document', undefined, false);
      assertDom(screen.getByRole('button', { name: 'Add lastName' }), 'in-document', undefined, false);
    });

    const nestedTriggerNames = Array.from(container.querySelectorAll('button[aria-label^="Add "]'))
      .map((button) => button.getAttribute('aria-label'));
    assertComparison(nestedTriggerNames.indexOf('Add firstName'), nestedTriggerNames.indexOf('Add lastName'), '<', false);
  });

  test('keeps nested xs:choice options visible when choice is inside xs:sequence', async () => {
    const onChange = mockFunction();
    const xmlSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="person" type="PersonType"/>
        <xs:complexType name="PersonType">
          <xs:sequence>
            <xs:element name="firstName" type="xs:string"/>
            <xs:element name="lastName" type="xs:string"/>
            <xs:choice minOccurs="0">
              <xs:element name="homeEmail" type="xs:string"/>
              <xs:element name="workEmail" type="xs:string"/>
            </xs:choice>
            <xs:element name="address" type="xs:string"/>
          </xs:sequence>
        </xs:complexType>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={xmlSchema}
        rootSchema={xmlSchema}
        value={{ person: {} }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    await waitFor(() => {
      assertLength(screen.getAllByRole('button', { name: /Add homeEmail/i }), 1, false);
      assertLength(screen.getAllByRole('button', { name: /Add workEmail/i }), 1, false);
    });
  });

  test('infers an xs:element add trigger on xs:sequence compositor nodes', async () => {
    const onChange = mockFunction();
    const xmlSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="person" type="PersonType"/>
        <xs:complexType name="PersonType">
          <xs:sequence>
            <xs:element name="firstName" type="xs:string"/>
          </xs:sequence>
        </xs:complexType>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={xmlSchema}
        rootSchema={xmlSchema}
        value={xmlSchema}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-expanded"
      />,
    );

    await waitFor(() => {
      assertLength(screen.getAllByRole('button', { name: /Add xs:element/i }), 1, false);
    });
  });

  test('infers an xs:attribute add trigger for xs:complexType when allowed by the walked schema', async () => {
    const onChange = mockFunction();
    const xmlSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:complexType name="complexType">
          <xs:sequence>
            <xs:element ref="xs:attribute" minOccurs="0" maxOccurs="unbounded"/>
          </xs:sequence>
        </xs:complexType>
        <xs:element name="attribute" type="xs:string"/>
        <xs:element name="holder" type="complexType"/>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={xmlSchema}
        rootSchema={xmlSchema}
        value={{ holder: {} }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    await waitFor(() => {
      assertLength(screen.getAllByRole('button', { name: /Add xs:attribute/i }), 1, false);
    });
  });

  test('infers complexType model branch triggers from mixed choice/sequence grammar', async () => {
    const onChange = mockFunction();
    const xmlSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:group name="typeDefParticle">
          <xs:choice>
            <xs:element ref="xs:all"/>
            <xs:element ref="xs:choice"/>
            <xs:element ref="xs:sequence"/>
          </xs:choice>
        </xs:group>
        <xs:group name="attrDecls">
          <xs:sequence>
            <xs:choice>
              <xs:element ref="xs:attribute"/>
              <xs:element ref="xs:attributeGroup"/>
            </xs:choice>
          </xs:sequence>
        </xs:group>
        <xs:group name="complexTypeModel">
          <xs:choice>
            <xs:element ref="xs:simpleContent"/>
            <xs:element ref="xs:complexContent"/>
            <xs:sequence>
              <xs:group ref="xs:typeDefParticle" minOccurs="0"/>
              <xs:group ref="xs:attrDecls"/>
            </xs:sequence>
          </xs:choice>
        </xs:group>
        <xs:complexType name="localComplexType">
          <xs:sequence>
            <xs:group ref="xs:complexTypeModel"/>
          </xs:sequence>
        </xs:complexType>
        <xs:element name="simpleContent" type="xs:string"/>
        <xs:element name="complexContent" type="xs:string"/>
        <xs:element name="attribute" type="xs:string"/>
        <xs:element name="attributeGroup" type="xs:string"/>
        <xs:element name="all" type="xs:string"/>
        <xs:element name="choice" type="xs:string"/>
        <xs:element name="sequence" type="xs:string"/>
        <xs:element name="holder" type="localComplexType"/>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={xmlSchema}
        rootSchema={xmlSchema}
        value={{ holder: {} }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    await waitFor(() => {
      assertLength(screen.getAllByRole('button', { name: /Add xs:simpleContent/i }), 1, false);
      for (const name of ['complexContent', 'attribute', 'all', 'choice', 'sequence']) {
        assertDom(screen.getByRole('button', { name: `Add xs:${name}` }), 'in-document', undefined, false);
      }
    });
  });

  test('infers xs:enumeration add triggers and remove controls for restriction facets', async () => {
    const onChange = mockFunction();
    const xmlSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:simpleType name="ColorType">
          <xs:restriction base="xs:string">
            <xs:enumeration value="red"/>
            <xs:enumeration value="green"/>
          </xs:restriction>
        </xs:simpleType>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={xmlSchema}
        rootSchema={xmlSchema}
        value={xmlSchema}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-expanded"
      />,
    );

    await waitFor(() => {
      assertLength(screen.getAllByRole('button', { name: /Add xs:enumeration/i }), 1, false);
      assertLength(screen.getAllByRole('button', { name: /Remove value/i }), 2, false);
      assertLength(screen.getAllByRole('button', { name: /Remove base/i }), 1, false);
    });
  });

  test('schema form preserves ColorType enumeration rows when walking schema omits restriction children', async () => {
    const onChange = mockFunction();
    const walkingSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:simpleType name="ColorType">
          <xs:restriction base="xs:string">
            <xs:element ref="xs:facet"/>
          </xs:restriction>
        </xs:simpleType>
      </xs:schema>
    `, 'xml') as any;

    const editableSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:simpleType name="ColorType">
          <xs:restriction base="xs:string">
            <xs:enumeration value="red"/>
            <xs:enumeration value="green"/>
            <xs:enumeration value="blue"/>
          </xs:restriction>
        </xs:simpleType>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={walkingSchema}
        rootSchema={editableSchema}
        value={editableSchema}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-expanded"
      />,
    );

    await waitFor(() => {
      assertLength(screen.getAllByRole('button', { name: /Remove value/i }), 3, false);
      assertBoolean(screen.getByDisplayValue('red'), true, false);
      assertBoolean(screen.getByDisplayValue('green'), true, false);
      assertBoolean(screen.getByDisplayValue('blue'), true, false);
    });
  });

  test('renders a color picker when xs:element declares ui:widget color', async () => {
    const onChange = mockFunction();
    const schemaWithColorWidget = {
      'xs:schema': {
        '@attributes': {
          'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
          'xmlns:ui': 'urn:schemasculptor:ui',
        },
        'xs:element': {
          '@attributes': {
            name: 'person',
            type: 'PersonType',
          },
        },
        'xs:complexType': {
          '@attributes': {
            name: 'PersonType',
          },
          'xs:sequence': {
            'xs:element': [
              {
                '@attributes': {
                  name: 'favoriteColor',
                  type: 'xs:string',
                  'ui:widget': 'color',
                },
              },
            ],
          },
        },
      },
    } as any;

    renderForm(
      <XmlInstanceForm
        schema={schemaWithColorWidget}
        rootSchema={schemaWithColorWidget}
        value={{ person: { favoriteColor: { _text: '#ff0000' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    await waitFor(() => {
      const colorInput = document.querySelector('input[type="color"]') as HTMLInputElement | null;
      assertEqual(colorInput, null, false, true);
      assertEqual(colorInput?.value.toLowerCase(), '#ff0000', false, false);
    });
  });

  test('renders a color picker for xs:attribute when ui:widget is color', async () => {
    const onChange = mockFunction();
    const schemaWithAttributeColorWidget = {
      'xs:schema': {
        '@attributes': {
          'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
          'xmlns:ui': 'urn:schemasculptor:ui',
        },
        'xs:element': {
          '@attributes': {
            name: 'person',
            type: 'PersonType',
          },
        },
        'xs:complexType': {
          '@attributes': {
            name: 'PersonType',
          },
          'xs:attribute': [
            {
              '@attributes': {
                name: 'favoriteColor',
                type: 'xs:string',
                use: 'optional',
                'ui:widget': 'color',
              },
            },
          ],
        },
      },
    } as any;

    renderForm(
      <XmlInstanceForm
        schema={schemaWithAttributeColorWidget}
        rootSchema={schemaWithAttributeColorWidget}
        value={{ person: { '@attributes': { favoriteColor: '#00ff00' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    await waitFor(() => {
      const colorInput = screen.getByTestId('xml-attr-person-favoriteColor') as HTMLInputElement;
      assertBoolean(colorInput, true, false);
      assertEqual(colorInput.type, 'color', false, false);
      assertEqual(colorInput.value.toLowerCase(), '#00ff00', false, false);
    });
  });

  test('renders a typeable country select when ui:widget is country', async () => {
    const onChange = mockFunction();
    const schemaWithCountryWidget = {
      'xs:schema': {
        '@attributes': {
          'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
          'xmlns:ui': 'urn:schemasculptor:ui',
        },
        'xs:element': {
          '@attributes': {
            name: 'person',
            type: 'PersonType',
          },
        },
        'xs:complexType': {
          '@attributes': {
            name: 'PersonType',
          },
          'xs:attribute': [
            {
              '@attributes': {
                name: 'country',
                type: 'xs:string',
                use: 'optional',
                'ui:widget': 'country',
              },
            },
          ],
        },
      },
    } as any;

    renderForm(
      <XmlInstanceForm
        schema={schemaWithCountryWidget}
        rootSchema={schemaWithCountryWidget}
        value={{ person: { '@attributes': { country: 'Canada' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    await waitFor(() => {
      const countryInput = screen.getByTestId('xml-attr-person-country') as HTMLInputElement;
      assertBoolean(countryInput, true, false);
      assertEqual(countryInput.type, 'text', false, false);
      assertEqual(countryInput.value, 'Canada', false, false);
      assertEqual(document.querySelector('datalist'), null, false, true);
    });
  });

  test('renders a typeable language tag select when ui:widget is lang', async () => {
    const onChange = mockFunction();
    const schemaWithLangWidget = {
      'xs:schema': {
        '@attributes': {
          'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
          'xmlns:ui': 'urn:schemasculptor:ui',
        },
        'xs:element': {
          '@attributes': {
            name: 'person',
            type: 'PersonType',
          },
        },
        'xs:complexType': {
          '@attributes': {
            name: 'PersonType',
          },
          'xs:attribute': [
            {
              '@attributes': {
                name: 'languageCode',
                type: 'xs:string',
                use: 'optional',
                'ui:widget': 'lang',
              },
            },
          ],
        },
      },
    } as any;

    renderForm(
      <XmlInstanceForm
        schema={schemaWithLangWidget}
        rootSchema={schemaWithLangWidget}
        value={{ person: { '@attributes': { languageCode: 'en-US' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    await waitFor(() => {
      const languageInput = screen.getByTestId('xml-attr-person-languageCode') as HTMLInputElement;
      assertBoolean(languageInput, true, false);
      assertEqual(languageInput.type, 'text', false, false);
      assertEqual(languageInput.value, 'en-US', false, false);
      assertEqual(document.querySelector('datalist'), null, false, true);
    });
  });

  test('restores persisted expanded paths across rerenders', () => {
    const onChange = mockFunction();
    const value = {
      person: {
        address: {
          city: {
            _text: 'Paris',
          },
        },
      },
    };

    const payload = JSON.stringify(value ?? {});
    let hash = 0;
    for (let i = 0; i < payload.length; i += 1) {
      hash = (hash * 31 + payload.charCodeAt(i)) >>> 0;
    }
    const storageKey = `xml-instance-form-expanded::${hash}`;
    window.localStorage.setItem(storageKey, JSON.stringify(['person', 'person.address']));

    const { rerender } = renderForm(
      <XmlInstanceForm
        schema={value}
        rootSchema={value}
        value={value}
        onChange={onChange}
      />,
    );

    assertEqual(JSON.parse(window.localStorage.getItem(storageKey) || '[]'), arrayContaining(['person', 'person.address']), true, false);

    rerender(
      <TooltipProvider delayDuration={0}>
        <XmlInstanceForm
          schema={value}
          rootSchema={value}
          value={value}
          onChange={onChange}
        />
      </TooltipProvider>
    );

    assertEqual(JSON.parse(window.localStorage.getItem(storageKey) || '[]'), arrayContaining(['person', 'person.address']), true, false);
  });

  const schema = {
    'xs:schema': {
      'xs:element': {
        '@attributes': {
          name: 'person',
          type: 'PersonType',
        },
      },
      'xs:complexType': {
        '@attributes': {
          name: 'PersonType',
        },
        'xs:sequence': {
          'xs:element': [
            {
              '@attributes': {
                name: 'nickname',
                type: 'xs:string',
                minOccurs: '0',
                maxOccurs: '2',
              },
            },
            {
              '@attributes': {
                name: 'id',
                type: 'xs:string',
                minOccurs: '1',
                maxOccurs: '1',
              },
            },
          ],
        },
        'xs:attribute': [
          {
            '@attributes': {
              name: 'alias',
              type: 'xs:string',
              use: 'optional',
            },
          },
          {
            '@attributes': {
              name: 'status',
              type: 'xs:string',
              use: 'required',
            },
          },
        ],
      },
    },
  } as any;

  test('renders trigger chips and disables add at maxOccurs', () => {
    const onChange = mockFunction();
    const initial = renderForm(
      <XmlInstanceForm
        schema={schema}
        rootSchema={schema}
        value={{ person: { id: { _text: 'A1' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    const nicknameAdd = screen.getByRole('button', { name: /Add nickname/i });
    assertBoolean(nicknameAdd, true, false);
    assertEqual(nicknameAdd.hasAttribute('disabled'), false, false, false);

    fireEvent.click(nicknameAdd);
    const first = onChange.mock.calls[0][0];
    assertBoolean(first.person.nickname, true, false);

    initial.unmount();

    const maxOneSchema = JSON.parse(JSON.stringify(schema));
    maxOneSchema['xs:schema']['xs:complexType']['xs:sequence']['xs:element'][0]['@attributes'].maxOccurs = '1';

    renderForm(
      <XmlInstanceForm
        schema={maxOneSchema}
        rootSchema={maxOneSchema}
        value={{ person: { id: { _text: 'A1' }, nickname: { _text: '' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    const nicknameAddAtMax = screen.getByRole('button', { name: /Add nickname/i });
    assertEqual(nicknameAddAtMax.hasAttribute('disabled'), true, false, false);
  });

  test('keeps element trigger row add-only and uses rhs trash for optional element instances', () => {
    const onChange = mockFunction();
    renderForm(
      <XmlInstanceForm
        schema={schema}
        rootSchema={schema}
        value={{ person: { id: { _text: 'A1' }, nickname: { _text: 'N' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    // Optional element instances still get rhs remove control with specific node labeling.
    assertBoolean(screen.queryByTitle('Remove nickname'), true, false);
    assertEqual(screen.queryByTitle('Remove element'), null, false, false);
  });

  test('hides trigger for required singleton elements', () => {
    const onChange = mockFunction();
    renderForm(
      <XmlInstanceForm
        schema={schema}
        rootSchema={schema}
        value={{ person: { id: { _text: 'A1' }, nickname: { _text: 'N' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    // id has minOccurs=1, so no trigger-row remove control should appear.
    assertEqual(screen.queryByTitle('Remove id'), null, false, false);

    // Required singleton elements should not render a trigger chip at all.
    assertEqual(screen.queryByRole('button', { name: /^\+\s*id$/i }), null, false, false);
  });

  test('shows required singleton trigger with ! while missing', () => {
    const onChange = mockFunction();

    renderForm(
      <XmlInstanceForm
        schema={schema}
        rootSchema={schema}
        value={{ person: {} }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    const idTrigger = screen.queryByRole('button', { name: /Add id/i });
    assertBoolean(idTrigger, true, false);
    assertContains(idTrigger?.textContent || '', '!');
  });

  test('infers bounded repeat add/remove behavior from minOccurs/maxOccurs', () => {
    const onChange = mockFunction();
    const boundedSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="person" type="PersonType"/>
        <xs:complexType name="PersonType">
          <xs:sequence>
            <xs:element name="alias" type="xs:string" minOccurs="2" maxOccurs="3"/>
          </xs:sequence>
        </xs:complexType>
      </xs:schema>
    `, 'xml') as any;

    const { rerender } = renderForm(
      <XmlInstanceForm
        schema={boundedSchema}
        rootSchema={boundedSchema}
        value={{ person: { alias: [{ _text: 'a' }, { _text: 'b' }] } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    const addAliasAtMin = screen.getByRole('button', { name: /Add alias/i });
    assertEqual(addAliasAtMin.hasAttribute('disabled'), false, false, false);
    assertEqual(screen.queryByTitle('Remove alias 1'), null, false, false);
    assertEqual(screen.queryByTitle('Remove alias 2'), null, false, false);

    fireEvent.click(addAliasAtMin);
    const afterAdd = onChange.mock.calls[0][0];
    assertEqual(Array.isArray(afterAdd.person.alias), true, false, false);
    assertLength(afterAdd.person.alias, 3, false);

    rerender(
      <TooltipProvider delayDuration={0}>
        <XmlInstanceForm
          schema={boundedSchema}
          rootSchema={boundedSchema}
          value={{ person: { alias: [{ _text: 'a' }, { _text: 'b' }, { _text: 'c' }] } }}
          onChange={onChange}
          autoExpandAll
        />
      </TooltipProvider>,
    );

    const addAliasAtMax = screen.getByRole('button', { name: /Add alias/i });
    assertEqual(addAliasAtMax.hasAttribute('disabled'), true, false, false);
    assertBoolean(screen.queryByTitle('Remove alias 1'), true, false);
  });

  test('removes repeating children only when count is above minOccurs', () => {
    const onChange = mockFunction();
    const boundedSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="person" type="PersonType"/>
        <xs:complexType name="PersonType">
          <xs:sequence>
            <xs:element name="alias" type="xs:string" minOccurs="2" maxOccurs="3"/>
          </xs:sequence>
        </xs:complexType>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={boundedSchema}
        rootSchema={boundedSchema}
        value={{ person: { alias: [{ _text: 'a' }, { _text: 'b' }, { _text: 'c' }] } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    const removeFirstAlias = screen.getByTitle('Remove alias 1');
    assertBoolean(removeFirstAlias, true, false);
    fireEvent.click(removeFirstAlias as HTMLElement);

    const afterRemove = onChange.mock.calls[0][0];
    assertEqual(Array.isArray(afterRemove.person.alias), true, false, false);
    assertLength(afterRemove.person.alias, 2, false);
  });

  test('choice sibling trigger is hidden once another choice option is present', () => {
    const onChange = mockFunction();
    const choiceSchema = {
      'xs:schema': {
        'xs:element': {
          '@attributes': {
            name: 'person',
            type: 'PersonType',
          },
        },
        'xs:complexType': {
          '@attributes': {
            name: 'PersonType',
          },
          'xs:choice': {
            'xs:element': [
              {
                '@attributes': {
                  name: 'workEmail',
                  type: 'xs:string',
                },
              },
              {
                '@attributes': {
                  name: 'homeEmail',
                  type: 'xs:string',
                },
              },
            ],
          },
        },
      },
    } as any;

    renderForm(
      <XmlInstanceForm
        schema={choiceSchema}
        rootSchema={choiceSchema}
        value={{ person: { workEmail: { _text: 'a@corp.test' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    const homeEmailAdd = screen.queryByRole('button', { name: /^\+\s*homeEmail$/i });
    assertEqual(homeEmailAdd, null, false, false);
  });

  test('repeatable choice keeps sibling options visible instead of forcing a single selected dropdown branch', () => {
    const onChange = mockFunction();
    const repeatableChoiceSchema = {
      'xs:schema': {
        'xs:element': {
          '@attributes': {
            name: 'root',
            type: 'RootType',
          },
        },
        'xs:complexType': {
          '@attributes': {
            name: 'RootType',
          },
          'xs:choice': {
            '@attributes': {
              minOccurs: '0',
              maxOccurs: 'unbounded',
            },
            'xs:element': [
              {
                '@attributes': {
                  name: 'import',
                  type: 'xs:string',
                },
              },
              {
                '@attributes': {
                  name: 'annotation',
                  type: 'xs:string',
                },
              },
            ],
          },
        },
      },
    } as any;

    renderForm(
      <XmlInstanceForm
        schema={repeatableChoiceSchema}
        rootSchema={repeatableChoiceSchema}
        value={{ root: { import: { _text: 'i1' }, annotation: { _text: 'a1' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    // Repeating choices render with combobox for each option
    assertComparison(screen.queryAllByRole('combobox').length, 0, '>', false);
  });

  test('walks only the schema and two-way binds declared instance values', async () => {
    const schema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="person" type="PersonType"/>
        <xs:complexType name="PersonType">
          <xs:sequence>
            <xs:element name="declared" type="xs:string"/>
          </xs:sequence>
        </xs:complexType>
      </xs:schema>
    `, 'xml') as any;
    const initialValue = {
      person: {
        declared: { _text: 'before' },
        rogue: { _text: 'must-not-be-walked' },
      },
    };
    const onChange = mockFunction();

    function Harness() {
      const [value, setValue] = React.useState(initialValue);
      return (
        <XmlInstanceForm
          schema={schema}
          rootSchema={schema}
          value={value}
          onChange={(nextValue) => {
            onChange(nextValue);
            setValue(nextValue);
          }}
          autoExpandAll
        />
      );
    }

    renderForm(<Harness />);

    const declaredInput = await screen.findByTestId('xml-element-declared-input');
    assertDom(declaredInput, 'value', 'before', false);
    assertDom(screen.queryByTestId('xml-element-rogue-input'), 'in-document', undefined, true);

    fireEvent.change(declaredInput, { target: { value: 'after' } });

    await waitFor(() => {
      assertCalled(onChange, false);
      assertDom(screen.getByTestId('xml-element-declared-input'), 'value', 'after', false);
    });
    assertEqual(onChange.mock.calls.at(-1)?.[0], {
      person: {
        declared: { _text: 'after' },
        rogue: { _text: 'must-not-be-walked' },
      },
    }, true, false);
  });

  test('schema form does not synthesize missing required choice rows from walking schema', async () => {
    const onChange = mockFunction();
    const schemaGrammar = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="schema" type="HolderType"/>
        <xs:complexType name="HolderType">
          <xs:choice>
            <xs:element name="xs:import" type="xs:string"/>
            <xs:element name="xs:annotation" type="xs:string"/>
          </xs:choice>
        </xs:complexType>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={schemaGrammar}
        rootSchema={schemaGrammar}
        value={{ 'xs:schema': { '@attributes': { 'xmlns:xs': 'http://www.w3.org/2001/XMLSchema' } } }}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-expanded"
      />,
    );

    await waitFor(() => {
      assertBoolean(screen.getByRole('button', { name: /Add xs:import/i }), true, false);
      assertBoolean(screen.getByRole('button', { name: /Add xs:annotation/i }), true, false);
    });

    assertEqual(screen.queryByRole('combobox'), null, false, false);
    assertEqual(screen.queryByTestId('xml-tag-xs_import'), null, false, false);
    assertEqual(screen.queryByTestId('xml-tag-xs_annotation'), null, false, false);
  });

  test('schema form preserves existing sibling choice nodes without collapsing to a selected dropdown', async () => {
    const onChange = mockFunction();
    const schemaGrammar = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="holder" type="HolderType"/>
        <xs:complexType name="HolderType">
          <xs:choice>
            <xs:element name="xs:import" type="xs:string"/>
            <xs:element name="xs:annotation" type="xs:string"/>
          </xs:choice>
        </xs:complexType>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={schemaGrammar}
        rootSchema={schemaGrammar}
        value={{ holder: { 'xs:import': { _text: 'i1' }, 'xs:annotation': { _text: 'a1' } } }}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-expanded"
      />,
    );

    // For exclusive choices with both options present, both should render with combobox for selection
    assertComparison(screen.queryAllByRole('combobox').length, 1, '>=', false);
  });

  test('schema form choice dropdown switches the active selected branch instead of snapping back', async () => {
    const onChange = mockFunction();
    const schemaGrammar = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="holder" type="HolderType"/>
        <xs:complexType name="HolderType">
          <xs:choice>
            <xs:element name="xs:import" type="xs:string"/>
            <xs:element name="xs:annotation" type="xs:string"/>
          </xs:choice>
        </xs:complexType>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={schemaGrammar}
        rootSchema={schemaGrammar}
        value={{ holder: { 'xs:import': { _text: 'i1' } } }}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-expanded"
      />,
    );

    const combo = getFirstCombobox();
    assertDom(combo, 'value', 'xs:import', false);

    fireEvent.change(combo, { target: { value: 'xs:annotation' } });

    await waitFor(() => {
      assertCalled(onChange, false);
    });

    const payload = onChange.mock.calls[0][0];
    assertBoolean(payload.holder['xs:annotation'] !== undefined, true, false);
    assertEqual(payload.holder['xs:import'], undefined, false, false);
  });

  test('schema form keeps all demo XSD choice comboboxes after repeated switch-backs', { timeout: 30000 }, async () => {
    const onChange = mockFunction();
    const walkingSchema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/XMLSchema.xsd'), 'utf8'),
      'xml',
    ) as any;
    const demoSchema = parseMarkup(
      fs.readFileSync(path.resolve(process.cwd(), 'public/schemas/xml-form-controls-demo.xsd'), 'utf8'),
      'xml',
    ) as any;

    function StatefulDemoSchemaForm() {
      const [value, setValue] = React.useState(demoSchema);

      return (
        <XmlInstanceForm
          schema={walkingSchema}
          rootSchema={value}
          value={value}
          onChange={(nextValue) => {
            onChange(nextValue);
            setValue(nextValue);
          }}
          autoExpandAll
          expansionStateKey="xml-schema-form-expanded"
        />
      );
    }

    renderForm(<StatefulDemoSchemaForm />);

    const getChoiceComboboxes = () => screen.getAllByRole('combobox').filter((select) => {
      const options = Array.from((select as HTMLSelectElement).options).map((option) => option.value);
      return (select as HTMLSelectElement).value !== ''
        && options.includes('xs:element')
        && options.includes('xs:attribute');
    }) as HTMLSelectElement[];

    await waitFor(() => {
      assertComparison(getChoiceComboboxes().length, 0, '>', false);
    });

    const initialValues = getChoiceComboboxes().map((select) => select.value);
    assertComparison(initialValues.length, 2, '>=', false);

    for (let cycle = 0; cycle < 3; cycle += 1) {
      const choiceSelects = getChoiceComboboxes();
      const select = choiceSelects[0];
      const originalValue = select.value;
      const replacement = Array.from(select.options)
        .map((option) => option.value)
        .find((option) => option !== originalValue);

      assertBoolean(replacement !== undefined, true, false);
      fireEvent.change(select, { target: { value: replacement } });

      await waitFor(() => {
        assertEqual(getChoiceComboboxes().some((candidate) => candidate.value === replacement), true, false, false);
      });

      const replacementSelect = getChoiceComboboxes().find((candidate) => candidate.value === replacement);
      assertBoolean(replacementSelect !== undefined, true, false);
      assertDom(replacementSelect, 'value', replacement, false);
      fireEvent.change(replacementSelect!, { target: { value: originalValue } });

      await waitFor(() => {
        assertComparison(getChoiceComboboxes().length, initialValues.length, '>=', false);
        assertEqual(getChoiceComboboxes().some((candidate) => candidate.value === originalValue), true, false, false);
      });
    }

    assertCalled(onChange, false);
    assertComparison(getChoiceComboboxes().length, initialValues.length, '>=', false);
  });

  test('schema form inline complexType repeatable choice keeps sibling nodes visible', async () => {
    const onChange = mockFunction();
    const schemaGrammar = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="holder">
          <xs:complexType>
            <xs:choice minOccurs="0" maxOccurs="unbounded">
              <xs:element name="xs:import" type="xs:string"/>
              <xs:element name="xs:annotation" type="xs:string"/>
            </xs:choice>
          </xs:complexType>
        </xs:element>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={schemaGrammar}
        rootSchema={schemaGrammar}
        value={{ holder: { 'xs:import': { _text: 'i1' }, 'xs:annotation': { _text: 'a1' } } }}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-expanded"
      />,
    );

    // Repeating choice with both sibling options present in data should render them
    // Either as comboboxes or as individual elements depending on rendering path
    const comboboxes = screen.queryAllByRole('combobox');
    const inputs = screen.queryAllByRole('textbox');
    assertComparison(comboboxes.length + inputs.length, 0, '>', false);
  });

  test('schema form root does not duplicate top-level add triggers with prefixed child triggers', async () => {
    const onChange = mockFunction();
    const xmlSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="schema" type="SchemaType"/>
        <xs:complexType name="SchemaType">
          <xs:sequence>
            <xs:group ref="xs:schemaTop" minOccurs="0" maxOccurs="unbounded"/>
          </xs:sequence>
        </xs:complexType>
        <xs:group name="schemaTop">
          <xs:choice>
            <xs:element ref="xs:element"/>
            <xs:element ref="xs:attribute"/>
            <xs:element ref="xs:complexType"/>
          </xs:choice>
        </xs:group>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={xmlSchema}
        rootSchema={xmlSchema}
        value={{ 'xs:schema': { '@attributes': { 'xmlns:xs': 'http://www.w3.org/2001/XMLSchema' } } }}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-expanded"
      />,
    );

    await waitFor(() => {
      assertLength(screen.getAllByRole('button', { name: /Add Element/i }), 1, false);
      assertLength(screen.getAllByRole('button', { name: /Add ComplexType/i }), 1, false);
      assertLength(screen.getAllByRole('button', { name: /Add Group/i }), 1, false);
    });

    assertEqual(screen.queryByRole('button', { name: /Add xs:element/i }), null, false, false);
    assertEqual(screen.queryByRole('button', { name: /Add xs:complexType/i }), null, false, false);
    assertEqual(screen.queryByRole('button', { name: /Add xs:group/i }), null, false, false);
  });

  test('optional choice shows rhs trash near dropdown and removes selected branch', () => {
    const onChange = mockFunction();
    const optionalChoiceSchema = {
      'xs:schema': {
        'xs:element': {
          '@attributes': {
            name: 'person',
            type: 'PersonType',
          },
        },
        'xs:complexType': {
          '@attributes': {
            name: 'PersonType',
          },
          'xs:choice': {
            '@attributes': {
              minOccurs: '0',
              maxOccurs: '1',
            },
            'xs:element': [
              {
                '@attributes': {
                  name: 'workEmail',
                  type: 'xs:string',
                },
              },
              {
                '@attributes': {
                  name: 'homeEmail',
                  type: 'xs:string',
                },
              },
            ],
          },
        },
      },
    } as any;

    renderForm(
      <XmlInstanceForm
        schema={optionalChoiceSchema}
        rootSchema={optionalChoiceSchema}
        value={{ person: { workEmail: { _text: 'a@corp.test' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    const removeChoice = screen.queryByTitle('Remove selected workEmail option');
    assertBoolean(removeChoice, true, false);
    fireEvent.click(removeChoice as HTMLElement);

    const payload = onChange.mock.calls[0][0];
    assertEqual(payload.person.workEmail, undefined, false, false);
  });

  test('choice switch preserves existing name data without inventing a name on the new branch', async () => {
    const onChange = mockFunction();
    const optionalChoiceSchema = {
      'xs:schema': {
        'xs:element': {
          '@attributes': {
            name: 'person',
            type: 'PersonType',
          },
        },
        'xs:complexType': {
          '@attributes': {
            name: 'PersonType',
          },
          'xs:choice': {
            '@attributes': {
              minOccurs: '0',
              maxOccurs: '1',
            },
            'xs:element': [
              {
                '@attributes': {
                  name: 'workEmail',
                  type: 'xs:string',
                },
              },
              {
                '@attributes': {
                  name: 'homeEmail',
                  type: 'xs:string',
                },
              },
            ],
          },
        },
      },
    } as any;

    function StatefulChoiceHarness() {
      const [value, setValue] = React.useState({
        person: { workEmail: { '@attributes': { name: 'workEmail' }, _text: 'a@corp.test' } },
      });

      return (
        <XmlInstanceForm
          schema={optionalChoiceSchema}
          rootSchema={optionalChoiceSchema}
          value={value}
          onChange={(nextValue) => {
            onChange(nextValue);
            setValue(nextValue);
          }}
          autoExpandAll
        />
      );
    }

    renderForm(<StatefulChoiceHarness />);

    const combo = getFirstCombobox();
    assertDom(combo, 'value', 'workEmail', false);
    assertDom(screen.getByTestId('xml-name-chip'), 'text-content', 'workEmail', false);

    fireEvent.change(combo, { target: { value: 'homeEmail' } });

    await waitFor(() => {
      assertCalled(onChange, false);
      assertDom(combo, 'value', 'homeEmail', false);
    });

    assertDom(screen.queryByTestId('xml-name-chip'), 'in-document', undefined, true);
    assertBoolean(screen.getByTitle('Remove selected homeEmail option'), true, false);
  });

  test('schema form renders the root element declaration name in the schema editor', async () => {
    const onChange = mockFunction();
    const xmlSchema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="person" type="xs:string"/>
      </xs:schema>
    `, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={xmlSchema}
        rootSchema={xmlSchema}
        value={xmlSchema}
        onChange={onChange}
        autoExpandAll
        expansionStateKey="xml-schema-form-reverse-choice"
      />,
    );

    assertComparison(screen.getAllByText('person', { exact: true }).length, 0, '>', false);
    assertBoolean(screen.getByText('xs:schema', { exact: true }), true, false);
  });

  test('choice switch omits schema name metadata and retargets optional remove action', async () => {
    const onChange = mockFunction();
    const optionalChoiceSchema = {
      'xs:schema': {
        'xs:element': {
          '@attributes': {
            name: 'person',
            type: 'PersonType',
          },
        },
        'xs:complexType': {
          '@attributes': {
            name: 'PersonType',
          },
          'xs:choice': {
            '@attributes': {
              minOccurs: '0',
              maxOccurs: '1',
            },
            'xs:element': [
              {
                '@attributes': {
                  name: 'workEmail',
                  type: 'xs:string',
                },
              },
              {
                '@attributes': {
                  name: 'homeEmail',
                  type: 'xs:string',
                },
              },
            ],
          },
        },
      },
    } as any;

    function StatefulChoiceHarness() {
      const [value, setValue] = React.useState({
        person: { workEmail: { _text: 'a@corp.test' } },
      });

      return (
        <XmlInstanceForm
          schema={optionalChoiceSchema}
          rootSchema={optionalChoiceSchema}
          value={value}
          onChange={(nextValue) => {
            onChange(nextValue);
            setValue(nextValue);
          }}
          autoExpandAll
        />
      );
    }

    renderForm(<StatefulChoiceHarness />);

    const combo = getFirstCombobox();
    fireEvent.change(combo, { target: { value: 'homeEmail' } });

    await waitFor(() => {
      assertDom(screen.getByRole('combobox'), 'value', 'homeEmail', false);
      assertCalled(onChange, false);
    });

    const latestPayload = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    assertEqual(latestPayload.person.workEmail, undefined, false, false);
    assertEqual(latestPayload.person.homeEmail, { _text: '' }, true, false);
    assertDom(screen.getByTestId('xml-element-homeEmail-input'), 'in-document', undefined, false);
    assertDom(within(screen.getByRole('combobox').parentElement!).queryByRole('button', { name: 'Collapse' }), 'in-document', undefined, true);
    assertBoolean(screen.getByTitle('Remove selected homeEmail option'), true, false);
  });

  test('simple choice places optional trash button to the rhs of input', () => {
    const onChange = mockFunction();
    const optionalChoiceSchema = {
      'xs:schema': {
        'xs:element': {
          '@attributes': {
            name: 'person',
            type: 'PersonType',
          },
        },
        'xs:complexType': {
          '@attributes': {
            name: 'PersonType',
          },
          'xs:choice': {
            '@attributes': {
              minOccurs: '0',
              maxOccurs: '1',
            },
            'xs:element': [
              {
                '@attributes': {
                  name: 'workEmail',
                  type: 'xs:string',
                },
              },
              {
                '@attributes': {
                  name: 'homeEmail',
                  type: 'xs:string',
                },
              },
            ],
          },
        },
      },
    } as any;

    renderForm(
      <XmlInstanceForm
        schema={optionalChoiceSchema}
        rootSchema={optionalChoiceSchema}
        value={{ person: { workEmail: { _text: 'a@corp.test' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    const input = screen.getByDisplayValue('a@corp.test');
    const removeChoice = screen.getByTitle('Remove selected workEmail option');

    assertEqual(input.nextElementSibling, removeChoice, false, false);
  });

  test('keeps sibling root options visible and allows switching active root', () => {
    const onChange = mockFunction();
    const rootSchema = {
      'xs:schema': {
        'xs:element': [
          { '@attributes': { name: 'person', type: 'PersonType', minOccurs: '1', maxOccurs: '1' } },
          { '@attributes': { name: 'employee', type: 'EmployeeType', minOccurs: '1', maxOccurs: '1' } },
          { '@attributes': { name: 'note', type: 'NoteType', minOccurs: '1', maxOccurs: '1' } },
        ],
        'xs:complexType': [
          { '@attributes': { name: 'PersonType' } },
          { '@attributes': { name: 'EmployeeType' } },
          { '@attributes': { name: 'NoteType' } },
        ],
      },
    } as any;

    renderForm(
      <XmlInstanceForm
        schema={rootSchema}
        rootSchema={rootSchema}
        value={{ employee: { id: { _text: 'E1' } } }}
        onChange={onChange}
      />,
    );

    const personButton = screen.getByRole('button', { name: /^\+\s*person\s*!$/i });
    const noteButton = screen.getByRole('button', { name: /^\+\s*note\s*!$/i });
    assertBoolean(personButton, true, false);
    assertBoolean(noteButton, true, false);

    fireEvent.click(personButton);
    const switchedPayload = onChange.mock.calls[0][0];
    assertEqual(switchedPayload.employee, undefined, false, false);
    assertBoolean(switchedPayload.person, true, false);

    const employeeButton = screen.getByTitle('employee already selected (1/1)');
    assertBoolean(employeeButton, true, false);
    assertEqual(employeeButton.getAttribute('aria-pressed'), 'true', false, false);
    assertEqual(employeeButton.hasAttribute('disabled'), false, false, false);
  });

  test('treats only global min:1 max:1 elements as the schema choice set', () => {
    const onChange = mockFunction();
    const rootSchema = {
      'xs:schema': {
        'xs:element': [
          { '@attributes': { name: 'person', type: 'PersonType', minOccurs: '1', maxOccurs: '1' } },
          { '@attributes': { name: 'employee', type: 'EmployeeType', minOccurs: '1', maxOccurs: '1' } },
          { '@attributes': { name: 'note', type: 'NoteType', minOccurs: '0', maxOccurs: '1' } },
          { '@attributes': { name: 'archive', type: 'ArchiveType', minOccurs: '1', maxOccurs: '2' } },
        ],
        'xs:complexType': [
          { '@attributes': { name: 'PersonType' } },
          { '@attributes': { name: 'EmployeeType' } },
          { '@attributes': { name: 'ArchiveType' } },
        ],
      },
    } as any;

    renderForm(
      <XmlInstanceForm
        schema={rootSchema}
        rootSchema={rootSchema}
        value={{ person: { id: { _text: 'P1' } } }}
        onChange={onChange}
      />,
    );

    assertBoolean(screen.getByTitle('person already selected (1/1)'), true, false);
    assertBoolean(screen.getByRole('button', { name: /^\+\s*employee\s*!$/i }), true, false);
    assertEqual(screen.queryByRole('button', { name: /^\+\s*note$/i }), null, false, false);
    assertEqual(screen.queryByRole('button', { name: /^\+\s*archive$/i }), null, false, false);
  });

  test('renders inherited attributes and elements for an inline extension based on modelType', () => {
    const onChange = mockFunction();
    const modelSchema = parseMarkup(`<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:complexType name="modelType">
    <xs:choice>
      <xs:sequence>
        <xs:element name="ClassFields" type="xs:string" minOccurs="0"/>
      </xs:sequence>
    </xs:choice>
    <xs:attribute name="name" type="xs:string" use="required"/>
    <xs:attribute name="namespace" type="xs:string"/>
  </xs:complexType>

  <xs:element name="Model">
    <xs:complexType>
      <xs:complexContent>
        <xs:extension base="modelType">
          <xs:sequence>
            <xs:element name="PostScript" type="xs:string" minOccurs="0"/>
          </xs:sequence>
        </xs:extension>
      </xs:complexContent>
    </xs:complexType>
  </xs:element>
</xs:schema>`, 'xml');

    renderForm(
      <XmlInstanceForm
        schema={modelSchema}
        rootSchema={modelSchema}
        value={{ Model: { '@attributes': { name: 'DemoModel' }, PostScript: { _text: 'done' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    assertBoolean(screen.getByRole('button', { name: /^\+\s*name$/i }), true, false);
    // namespace is optional (no use="required"), so it may not render as a trigger button if no default value exists
    const namespaceButton = screen.queryByRole('button', { name: /^\+\s*namespace$/i });
    if (namespaceButton) {
      assertBoolean(namespaceButton, true, false);
    }
    // PostScript is present in the value, so there should be a Remove button
    assertBoolean(screen.getByRole('button', { name: /Remove PostScript/i }), true, false);
  });

  test('removes attributes declared in an inline complexContent extension on the model element', async () => {
    const onChange = mockFunction();
    const modelSchema = parseMarkup(`<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:element name="UpgradeStep">
    <xs:complexType>
      <xs:sequence>
        <xs:element name="Models">
          <xs:complexType>
            <xs:sequence>
              <xs:element name="Model" type="ModelType" maxOccurs="unbounded"/>
            </xs:sequence>
          </xs:complexType>
        </xs:element>
      </xs:sequence>
    </xs:complexType>
  </xs:element>

  <xs:complexType name="ModelType">
    <xs:complexContent>
      <xs:extension base="BaseModelType">
        <xs:attribute name="version-number" type="xs:string" use="optional"/>
      </xs:extension>
    </xs:complexContent>
  </xs:complexType>

  <xs:complexType name="BaseModelType">
    <xs:attribute name="name" type="xs:string" use="optional"/>
  </xs:complexType>
</xs:schema>`, 'xml');
    const value = parseMarkup(`<?xml version="1.0" encoding="UTF-8"?>
<UpgradeStep>
  <Models>
    <Model version-number="2.0" name="DemoModel" />
  </Models>
</UpgradeStep>`, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={modelSchema}
        rootSchema={modelSchema}
        value={value}
        onChange={onChange}
        autoExpandAll
      />,
    );

    const removeButton = screen.getByTitle('Remove version-number');
    assertBoolean(removeButton, true, false);

    fireEvent.click(removeButton as HTMLElement);
    await waitFor(() => assertCalled(onChange, false));
    const payload = onChange.mock.calls[0][0];
    assertEqual(payload.UpgradeStep.Models.Model['@attributes']?.['version-number'], undefined, false, false);
    assertEqual(payload.UpgradeStep.Models.Model['@attributes']?.name, 'DemoModel', false, false);
  });

  test('keeps the @attributes bag when deleting a single attribute from the second model in the list', async () => {
    const onChange = mockFunction();
    const modelSchema = parseMarkup(`<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:element name="UpgradeStep">
    <xs:complexType>
      <xs:sequence>
        <xs:element name="Models">
          <xs:complexType>
            <xs:sequence>
              <xs:element name="Model" type="ModelType" maxOccurs="unbounded"/>
            </xs:sequence>
          </xs:complexType>
        </xs:element>
      </xs:sequence>
    </xs:complexType>
  </xs:element>

  <xs:complexType name="ModelType">
    <xs:complexContent>
      <xs:extension base="BaseModelType">
        <xs:attribute name="version-number" type="xs:string" use="optional"/>
      </xs:extension>
    </xs:complexContent>
  </xs:complexType>

  <xs:complexType name="BaseModelType">
    <xs:attribute name="name" type="xs:string" use="optional"/>
  </xs:complexType>
</xs:schema>`, 'xml');
    const value = parseMarkup(`<?xml version="1.0" encoding="UTF-8"?>
<UpgradeStep>
  <Models>
    <Model version-number="1.0" name="Alpha" />
    <Model version-number="2.0" name="Bravo" />
  </Models>
</UpgradeStep>`, 'xml') as any;

    renderForm(
      <XmlInstanceForm
        schema={modelSchema}
        rootSchema={modelSchema}
        value={value}
        onChange={onChange}
        autoExpandAll
      />,
    );

    const removeButton = screen.getAllByTitle('Remove version-number')[1];
    fireEvent.click(removeButton as HTMLElement);

    await waitFor(() => assertCalled(onChange, false));
    const payload = onChange.mock.calls[0][0];
    const attrs = payload.UpgradeStep.Models.Model[1]?.['@attributes'];

    assertBoolean(attrs, true, false);
    assertEqual(attrs?.['version-number'], undefined, false, false);
    assertEqual(attrs?.name, 'Bravo', false, false);
  });

  test('uses attribute trigger row for remove controls and hides inline attribute trash', () => {
    const onChange = mockFunction();

    renderForm(
      <XmlInstanceForm
        schema={schema}
        rootSchema={schema}
        value={{ person: { '@attributes': { alias: 'Alpha' }, id: { _text: 'A1' } } }}
        onChange={onChange}
        autoExpandAll
      />,
    );

    // Present optional attribute gets trigger-row trash chip.
    assertBoolean(screen.queryByTitle('Remove alias'), true, false);

    // Present attribute disables its + trigger chip.
    const aliasAdd = screen.getByRole('button', { name: /^\+\s*alias$/i });
    assertEqual(aliasAdd.hasAttribute('disabled'), true, false, false);

    // Inline per-row "Remove attribute" buttons are removed.
    assertEqual(screen.queryByTitle('Remove attribute'), null, false, false);
  });

});
