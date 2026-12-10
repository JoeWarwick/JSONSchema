import { beforeEach, describe, it } from 'node:test';
import { any, anything, assertBoolean, assertCalled, assertCalledTimes, assertCalledWith, assertComparison, assertContains, assertDom, assertEqual, assertLength, assertPartial, clearMockCalls, each, mockFunction, mockMethod, objectContaining } from '~/test/node-test-helpers';
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { Workbench } from './workbench';
import { parseMarkup } from '~/utils/markup';
import { toast } from 'sonner';

const toastError = mockMethod(toast, 'error');
toastError.mock.mockImplementation(() => '');


const STORAGE_KEY = 'schema-sculptor-schema';

describe('Workbench ERD SQLite export', () => {
  beforeEach(() => {
    localStorage.clear();
    clearMockCalls();
  });

  it('explains that sign-in is required before requesting a SQLite database', async () => {
    localStorage.setItem('schema-sculptor-erd', JSON.stringify({
      tables: [{
        id: 'Person',
        name: 'Person',
        clrName: 'Person',
        columns: [{ name: 'Id', type: 'int', isNullable: false, isPrimaryKey: true, isForeignKey: false }],
        navigations: [],
      }],
      relationships: [],
      sourceFiles: [],
      diagnostics: [],
    }));

    const originalFetch = global.fetch;
    const fetchMock = mockFunction(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ user: null, googleEnabled: false, csrfToken: 'test-csrf-token' }),
    } as unknown as Response));
    global.fetch = fetchMock as typeof fetch;

    try {
      render(<Workbench kind="erd" />);
      fireEvent.pointerDown(await screen.findByRole('menuitem', { name: /^ERD$/ }), { bubbles: true, cancelable: true });
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Generate SQLite database' }));

      await waitFor(() => assertCalledWith(toastError, ['Sign in using Account before generating the SQLite database.'], false));
      assertCalledTimes(fetchMock, 1, false);
      assertCalledWith(fetchMock, ['/api/auth/session', anything()], false);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('sends the ERD model to the SQLite endpoint and downloads the database', async () => {
    const model = {
      tables: [{
        id: 'Person',
        name: 'Person',
        clrName: 'Person',
        columns: [{ name: 'Id', type: 'int', isNullable: false, isPrimaryKey: true, isForeignKey: false }],
        navigations: [],
      }],
      relationships: [],
      sourceFiles: [],
      diagnostics: [],
    };
    localStorage.setItem('schema-sculptor-erd', JSON.stringify(model));

    const originalFetch = global.fetch;
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    const fetchMock = mockFunction(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/auth/session') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            user: { email: 'editor@example.test', emailConfirmed: true, hasPassword: true, hasGoogleLogin: false },
            googleEnabled: false,
            csrfToken: 'test-csrf-token',
          }),
        } as unknown as Response;
      }
      return {
        ok: true,
        blob: async () => new Blob(['sqlite database']),
      } as Response;
    });
    const createObjectURL = mockFunction<(...args: [Blob | MediaSource]) => string>(() => 'blob:sqlite');
    let downloadedFilename = '';
    const click = mockMethod(HTMLAnchorElement.prototype, 'click').mock.mockImplementation(function (this: HTMLAnchorElement) {
      downloadedFilename = this.download;
    });
    global.fetch = fetchMock as typeof fetch;
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = mockFunction();

    try {
      render(<Workbench kind="erd" />);
      fireEvent.pointerDown(await screen.findByRole('menuitem', { name: /^ERD$/ }), { bubbles: true, cancelable: true });
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Generate SQLite database' }));

      await waitFor(() => assertCalledTimes(fetchMock, 2, false));
      const apiCall = fetchMock.mock.calls.find(([input]) => String(input) === '/api/schema/generate-sqlite');
      const request = (apiCall as unknown as [RequestInfo | URL, RequestInit])[1];
      assertEqual(apiCall, ['/api/schema/generate-sqlite', objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': 'test-csrf-token' },
      })], true, false);
      assertPartial(JSON.parse(request.body as string), {
        workbenchId: any(String),
        tables: model.tables,
        relationships: model.relationships,
      }, false);
      assertCalledWith(createObjectURL, [any(Blob)], false);
      assertEqual(downloadedFilename, 'schema-sculptor.sqlite', false, false);
    } finally {
      global.fetch = originalFetch;
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      click.mock.restore();
    }
  });
});

describe('Workbench instance rebinding after schema edits', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('removes deleted JSON properties from the current instance', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      type: 'object',
      properties: {
        keep: { type: 'string' },
        remove: { type: 'string' },
      },
    }));
    localStorage.setItem('schema-sculptor-instance', JSON.stringify({
      keep: 'kept',
      remove: 'removed',
    }));

    render(<Workbench />);
    fireEvent.click(await screen.findByRole('button', { name: 'Schema Form' }));

    const propertyEditor = await screen.findByTestId('prop-remove');
    fireEvent.click(within(propertyEditor).getByTitle('Remove this property'));

    await waitFor(() => {
      assertEqual(
        JSON.parse(localStorage.getItem('schema-sculptor-instance') || 'null'),
        { keep: 'kept' },
        true,
        false,
      );
    });
  });

  it('preserves instance data when a JSON property is renamed', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      type: 'object',
      properties: { oldName: { type: 'string' } },
    }));
    localStorage.setItem('schema-sculptor-instance', JSON.stringify({ oldName: 'preserved' }));

    render(<Workbench />);
    fireEvent.click(await screen.findByRole('button', { name: 'Schema Form' }));

    const propertyName = await screen.findByTestId('prop-oldName-name');
    fireEvent.change(propertyName, { target: { value: 'newName' } });
    fireEvent.blur(propertyName);

    await waitFor(() => {
      assertEqual(
        JSON.parse(localStorage.getItem('schema-sculptor-instance') || 'null'),
        { newName: 'preserved' },
        true,
        false,
      );
    });
  });

  it('preserves nested instance data when a JSON property is renamed', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      type: 'object',
      properties: {
        person: {
          type: 'object',
          properties: { oldName: { type: 'string' } },
        },
      },
    }));
    localStorage.setItem('schema-sculptor-instance', JSON.stringify({
      person: { oldName: 'preserved' },
    }));

    render(<Workbench />);
    fireEvent.click(await screen.findByRole('button', { name: 'Schema Form' }));

    const personEditor = await screen.findByTestId('prop-person');
    fireEvent.click(within(personEditor).getByTitle('Expand'));
    const propertyName = await screen.findByTestId('prop-oldName-name');
    fireEvent.change(propertyName, { target: { value: 'name' } });
    fireEvent.blur(propertyName);

    await waitFor(() => {
      assertEqual(
        JSON.parse(localStorage.getItem('schema-sculptor-instance') || 'null'),
        { person: { name: 'preserved' } },
        true,
        false,
      );
    });
  });
});

describe('Workbench integration - load unresolved $defs schema', () => {
  const unresolved = {
    $id: 'https://example.com/ecommerce.schema.json',
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $defs: {
      product: {
        $anchor: 'ProductSchema',
        type: 'object',
        properties: {
          name: { type: 'string' },
          price: { type: 'number', minimum: 0 }
        }
      },
      order: {
        $anchor: 'OrderSchema',
        type: 'object',
        properties: {
          orderId: { type: 'string' },
          items: { type: 'array', items: { $ref: '#ProductSchema' } }
        }
      }
    }
  } as any;

  beforeEach(() => {
    localStorage.clear();
  });

  each(it, [
    ['xml', '<person xmlns="urn:person"><name>Jane</name></person>', 'application/xml', 'data.xml'],
    ['yaml', 'person:\n  name: Jane\n', 'text/yaml', 'data.yaml'],
    ['json', '{"person":{"name":"Jane"}}', 'application/json', 'data.json'],
  ])('exports the current %s text without parsing it as JSON', async (language, content, mime, filename) => {
    localStorage.setItem('schema-sculptor-markup-language', language);
    localStorage.setItem(`schema-sculptor-instance-${language}`, content);
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    const create = mockFunction<(...args: [Blob | MediaSource]) => string>(() => 'blob:export');
    URL.createObjectURL = create;
    URL.revokeObjectURL = mockFunction();
    let downloadedFilename = '';
    const click = mockMethod(HTMLAnchorElement.prototype, 'click').mock.mockImplementation(function (this: HTMLAnchorElement) {
      downloadedFilename = this.download;
    });
    try {
      render(<Workbench />);
      await screen.findByRole('button', { name: `${language.toUpperCase()} Input` });
      const input = await screen.findByPlaceholderText(`Paste your ${language.toUpperCase()} here...`);
      await waitFor(() => assertContains((input as HTMLTextAreaElement).value, 'Jane'));
      const exportedText = (input as HTMLTextAreaElement).value;
      const menuName = language === 'xml' ? 'XML Doc' : language === 'yaml' ? 'YAML Doc' : 'JSON Doc';
      fireEvent.pointerDown(screen.getByRole('menuitem', { name: menuName }), { bubbles: true, cancelable: true });
      fireEvent.click(await screen.findByRole('menuitem', { name: `Save ${language.toUpperCase()}` }));
      assertCalledTimes(create, 1, false);
      const blob = create.mock.calls[0][0];
      if (!(blob instanceof Blob)) throw new Error('Expected an exported Blob');
      assertEqual(blob.type, mime, false, false);
      const text = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
      });
      assertEqual(text, exportedText, false, false);
      assertEqual(downloadedFilename, filename, false, false);
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      click.mock.restore();
    }
  });

  it('persists namespace-qualified XML form edits and restores them on remount', async () => {
    const schema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
        xmlns:tns="urn:person" targetNamespace="urn:person" elementFormDefault="qualified">
        <xs:element name="person"><xs:complexType><xs:sequence>
          <xs:element name="firstName" type="xs:string"/>
          <xs:element name="address"><xs:complexType><xs:sequence>
            <xs:element name="street" type="xs:string"/>
          </xs:sequence></xs:complexType></xs:element>
        </xs:sequence></xs:complexType></xs:element>
      </xs:schema>`, 'xml');
    localStorage.setItem('schema-sculptor-markup-language', 'xml');
    localStorage.setItem('schema-sculptor-schema-xml', JSON.stringify(schema));
    localStorage.setItem('schema-sculptor-instance-xml',
      '<tns:person xmlns:tns="urn:person"><tns:firstName>Jane</tns:firstName>' +
      '<tns:address><tns:street>Old Street</tns:street></tns:address></tns:person>');

    const view = render(<Workbench />);
    fireEvent.click(await screen.findByRole('button', { name: /Instance Form/i }));
    const rootLabel = await screen.findByTestId(/xml-tag-.*person$/);
    fireEvent.click(within(rootLabel.parentElement!).getByRole('button'));
    fireEvent.change(await screen.findByTestId('xml-element-firstName-input'), { target: { value: 'Janet' } });
    const addressLabel = await screen.findByTestId(/xml-tag-.*address$/);
    fireEvent.click(within(addressLabel.parentElement!).getByRole('button'));
    fireEvent.change(await screen.findByTestId('xml-element-street-input'), { target: { value: 'New Street' } });
    assertDom(screen.getByTestId('xml-element-firstName-input'), 'value', 'Janet', false);
    assertDom(screen.getByTestId('xml-element-street-input'), 'value', 'New Street', false);

    fireEvent.click(screen.getByRole('button', { name: /XML Input/i }));
    const xml = (screen.getByPlaceholderText(/Paste your XML here/i) as HTMLTextAreaElement).value;
    const document = new DOMParser().parseFromString(xml, 'application/xml');
    assertEqual(document.getElementsByTagName('tns:firstName')[0].textContent?.trim(), 'Janet', false, false);
    assertEqual(document.getElementsByTagName('tns:street')[0].textContent?.trim(), 'New Street', false, false);
    assertLength(document.getElementsByTagName('firstName'), 0, false);
    assertLength(document.getElementsByTagName('street'), 0, false);
    await waitFor(() => assertEqual(localStorage.getItem('schema-sculptor-instance-xml'), xml, false, false));

    view.unmount();
    render(<Workbench />);
    fireEvent.click(await screen.findByRole('button', { name: /Instance Form/i }));
    const restoredRoot = await screen.findByTestId(/xml-tag-.*person$/);
    fireEvent.click(within(restoredRoot.parentElement!).getByRole('button'));
    assertDom(await screen.findByTestId('xml-element-firstName-input'), 'value', 'Janet', false);
    const restoredAddress = await screen.findByTestId(/xml-tag-.*address$/);
    fireEvent.click(within(restoredAddress.parentElement!).getByRole('button'));
    assertDom(await screen.findByTestId('xml-element-street-input'), 'value', 'New Street', false);
  });

  it('loads and saves an ERD-origin XML graph through the authenticated runtime routes', async () => {
    const schema = parseMarkup(`
      <xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
        <xs:element name="Person"><xs:complexType><xs:sequence>
          <xs:element name="Id" type="xs:integer" minOccurs="0"/>
          <xs:element name="Name" type="xs:string"/>
        </xs:sequence></xs:complexType></xs:element>
      </xs:schema>`, 'xml');
    localStorage.setItem('schema-sculptor-markup-language', 'xml');
    localStorage.setItem('schema-sculptor-schema-xml', JSON.stringify(schema));
    localStorage.setItem('schema-sculptor-instance-xml', '<Person><Name>New person</Name></Person>');
    localStorage.setItem('schema-sculptor-erd-origin', JSON.stringify({
      workbenchId: 'erd-db',
      rootTableId: 'person',
    }));

    const originalFetch = global.fetch;
    const fetchMock = mockFunction(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/schema/erd-database/erd-db') {
        return {
          ok: true,
          json: async () => ({ tables: [{ id: 'person', records: [{ rowId: 5 }, { rowId: 6 }] }] }),
        } as Response;
      }
      if (url === '/schemas/XMLSchema.xsd') {
        return {
          ok: true,
          text: async () => '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"/>',
        } as Response;
      }
      if (url === '/api/schema/erd-xml/erd-db/person/5' && (!init?.method || init.method === 'GET')) {
        return {
          ok: true,
          headers: { get: (name: string) => name === 'X-ERD-Row-Id' ? '5' : null },
          text: async () => '<Person><Id>5</Id><Name>Existing</Name></Person>',
        } as unknown as Response;
      }
      if (url === '/api/schema/erd-xml/erd-db/person/6' && (!init?.method || init.method === 'GET')) {
        return {
          ok: true,
          headers: { get: (name: string) => name === 'X-ERD-Row-Id' ? '6' : null },
          text: async () => '<Person><Id>6</Id><Name>Second person</Name></Person>',
        } as unknown as Response;
      }
      if (url === '/api/schema/erd-xml/erd-db/person/5' && init?.method === 'PUT') {
        return {
          ok: true,
          headers: { get: (name: string) => name === 'X-ERD-Row-Id' ? '5' : null },
          text: async () => '<Person><Id>5</Id><Name>Updated</Name></Person>',
        } as unknown as Response;
      }
      if (url === '/api/auth/session') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            user: { email: 'editor@example.test', emailConfirmed: true, hasPassword: true, hasGoogleLogin: false },
            googleEnabled: false,
            csrfToken: 'test-csrf-token',
          }),
        } as unknown as Response;
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    global.fetch = fetchMock as typeof fetch;

    try {
      render(<Workbench />);
      fireEvent.click(await screen.findByRole('button', { name: /Instance Form/i }));
      const newGraphButton = await screen.findByRole('button', { name: 'New graph' });
      await waitFor(() => assertDom(newGraphButton, 'enabled', undefined, false));
      fireEvent.click(newGraphButton);
      const rootLabel = await screen.findByTestId(/xml-tag-.*Person$/);
      fireEvent.click(within(rootLabel.parentElement!).getByRole('button', { name: 'Expand' }));
      const nameInput = await screen.findByTestId('xml-element-Name-input');
      await waitFor(() => assertDom(nameInput, 'value', 'New person', false));

      const recordSelector = await screen.findByRole('combobox', { name: 'ERD record' });
      fireEvent.change(recordSelector, { target: { value: '5' } });
      fireEvent.click(screen.getByRole('button', { name: 'Load from ERD' }));
      await waitFor(() => assertDom(nameInput, 'value', 'Existing', false));
      fireEvent.change(nameInput, { target: { value: 'Updated' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save to ERD' }));

      await waitFor(() => assertCalledWith(fetchMock, ['/api/schema/erd-xml/erd-db/person/5', objectContaining({ method: 'PUT', headers: any(Object) })], false));
      const saveCall = fetchMock.mock.calls.find(([input, init]) =>
        String(input) === '/api/schema/erd-xml/erd-db/person/5' && init?.method === 'PUT');
      assertBoolean(saveCall !== undefined, true, false);
      assertEqual(new Headers(saveCall?.[1]?.headers).get('X-CSRF-TOKEN'), 'test-csrf-token', false, false);
      const savedXml = new DOMParser().parseFromString(String(saveCall?.[1]?.body), 'application/xml');
      assertEqual(savedXml.getElementsByTagName('Name')[0].textContent?.trim(), 'Updated', false, false);

      fireEvent.click(screen.getByRole('button', { name: 'Next ERD record' }));
      await waitFor(() => assertDom(nameInput, 'value', 'Second person', false));
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('clears invalid persisted XML instance content on hydration', async () => {
    localStorage.setItem('schema-sculptor-markup-language', 'xml');
    localStorage.setItem('schema-sculptor-instance-xml', 'null');

    render(<Workbench />);

    await waitFor(() => {
      assertEqual(localStorage.getItem('schema-sculptor-instance-xml'), null, false, false);
    });

    const xmlInputTab = screen.getByRole('button', { name: /XML Input/i });
    fireEvent.click(xmlInputTab);

    const xmlTextarea = screen.getByPlaceholderText(/Paste your XML here/i) as HTMLTextAreaElement;
    assertDom(xmlTextarea, 'in-document', undefined, false);
    assertEqual(xmlTextarea.value, '', false, false);
  });

  it('switching from JSON/YAML into XML clears invalid persisted XML instance content', async () => {
    localStorage.setItem('schema-sculptor-markup-language', 'json');
    localStorage.setItem('schema-sculptor-instance-xml', 'null');

    render(<Workbench />);

    const xmlToggle = screen.getByRole('radio', { name: /^XML$/i });
    fireEvent.click(xmlToggle);

    await waitFor(() => {
      assertEqual(localStorage.getItem('schema-sculptor-instance-xml'), null, false, false);
    });

    const xmlInputTab = screen.getByRole('button', { name: /XML Input/i });
    fireEvent.click(xmlInputTab);

    const xmlTextarea = screen.getByPlaceholderText(/Paste your XML here/i) as HTMLTextAreaElement;
    assertDom(xmlTextarea, 'in-document', undefined, false);
    assertEqual(xmlTextarea.value, '', false, false);
  });

  it('does not read persisted storage during the initial render pass', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(unresolved));
    const getItemSpy = mockMethod(Storage.prototype, 'getItem');

    render(<Workbench />);

    assertCalled(getItemSpy, true);
    getItemSpy.mock.restore();
  });

  it('renders SchemaEditorForm root type as object when schema loaded from storage', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(unresolved));
    render(<Workbench />);

    // Wait for reducer to produce a resolved schema before interacting with the UI
    await waitFor(() => {
      const badge = screen.getByTestId('schema-source-badge');
      assertDom(badge, 'text-content', /resolved/i, false);
    });

    // Open the Schema Form tab
    const schemaTab = screen.getByRole('button', { name: /Schema Form/i });
    assertDom(schemaTab, 'in-document', undefined, false);
    fireEvent.click(schemaTab);

    // The SchemaEditorForm renders Object buttons for the root type
    // Wait for these to appear after clicking the Schema Form tab
    await waitFor(() => {
      const objectBtns = screen.getAllByRole('button', { name: /^Object$/ });
      assertComparison(objectBtns.length, 0, '>', false);
      // The first one should be the root object button
      assertDom(objectBtns[0], 'style', 'font-weight: 700', false);
    });
  });

  it('shows XML schema root add buttons inferred from the XSD walk', async () => {
    const xmlSchemaMetadata = fs.readFileSync(path.join(process.cwd(), 'public', 'schemas', 'XMLSchema.xsd'), 'utf-8');
    const originalFetch = global.fetch;
    (global as any).fetch = mockFunction(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : String((input as Request).url);
      if (url === '/schemas/XMLSchema.xsd') {
        return {
          ok: true,
          text: async () => xmlSchemaMetadata,
        } as Response;
      }
      return {
        ok: false,
        status: 404,
        statusText: 'Not Found',
        text: async () => 'Not Found',
      } as Response;
    });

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

    localStorage.setItem('schema-sculptor-markup-language', 'xml');
    localStorage.setItem('schema-sculptor-schema-xml', JSON.stringify(xmlSchema));
    render(<Workbench />);

    await waitFor(() => {
      assertDom(screen.getByRole('radio', { name: /^XML$/i }), 'attribute', ['aria-checked', 'true'], false);
    });

    fireEvent.click(await screen.findByRole('button', { name: /Schema Form/i }));

    await waitFor(() => {
      assertDom(screen.getByRole('button', { name: /Add Element/i }), 'in-document', undefined, false);
      assertDom(screen.getByRole('button', { name: /Add ComplexType/i }), 'in-document', undefined, false);
      assertDom(screen.getByRole('button', { name: /Add SimpleType/i }), 'in-document', undefined, false);
      assertDom(screen.getByRole('button', { name: /Add Group/i }), 'in-document', undefined, false);
      assertDom(screen.getByRole('button', { name: /Add Notation/i }), 'in-document', undefined, false);
      assertDom(screen.getByRole('button', { name: /Add AttributeGroup/i }), 'in-document', undefined, false);
    });

    (global as any).fetch = originalFetch;
  });

  it('updates UI when uploading a schema file', async () => {
    render(<Workbench />);

    // Open Schema Form tab first, then upload the file
    const schemaTab = screen.getByRole('button', { name: /Schema Form/i });
    fireEvent.click(schemaTab);

    // Find the hidden file input and simulate uploading JSON content
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement | null;
    assertBoolean(fileInput, true, false);
    const file = new File([JSON.stringify(unresolved)], 'schema.json', { type: 'application/json' });
    // fire change event to load schema into reducer
    fireEvent.change(fileInput!, { target: { files: [file] } });

    // Wait for reducer to produce a resolved schema
    await waitFor(() => {
      const badge = screen.getByTestId('schema-source-badge');
      assertDom(badge, 'text-content', /resolved/i, false);
    });

    // The SchemaEditorForm renders Object buttons for the root type
    // Wait for these to appear after the schema is resolved
    await waitFor(() => {
      const objectBtns = screen.getAllByRole('button', { name: /^Object$/ });
      assertComparison(objectBtns.length, 0, '>', false);
      assertDom(objectBtns[0], 'style', 'font-weight: 700', false);
    });
  });

  it('updates the markup selector to match each loaded schema file', async () => {
    render(<Workbench />);

    const xmlToggle = screen.getByRole('radio', { name: 'XML' });
    fireEvent.click(xmlToggle);
    await waitFor(() => assertDom(xmlToggle, 'attribute', ['aria-checked', 'true'], false));

    const schemaFileInput = document.querySelector('input[type="file"][accept^=".json,.xml"]') as HTMLInputElement | null;
    assertBoolean(schemaFileInput, true, false);

    fireEvent.change(schemaFileInput!, {
      target: {
        files: [new File(['{"type":"object"}'], 'user-profile.schema.json', { type: 'application/json' })],
      },
    });
    await waitFor(() => {
      assertDom(screen.getByRole('radio', { name: 'JSON' }), 'attribute', ['aria-checked', 'true'], false);
    });

    fireEvent.change(schemaFileInput!, {
      target: {
        files: [new File([
          '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="profile" type="xs:string"/></xs:schema>',
        ], 'profile.xsd', { type: 'application/xml' })],
      },
    });
    await waitFor(() => {
      assertDom(screen.getByRole('radio', { name: 'XML' }), 'attribute', ['aria-checked', 'true'], false);
    });
  });

  it('updates the markup selector to match each loaded instance file', async () => {
    render(<Workbench />);

    const xmlToggle = screen.getByRole('radio', { name: 'XML' });
    fireEvent.click(xmlToggle);
    await waitFor(() => assertDom(xmlToggle, 'attribute', ['aria-checked', 'true'], false));

    const instanceFileInput = document.querySelector('input[type="file"]') as HTMLInputElement | null;
    assertBoolean(instanceFileInput, true, false);

    fireEvent.change(instanceFileInput!, {
      target: {
        files: [new File(['{"name":"Ada"}'], 'profile.json', { type: 'application/json' })],
      },
    });
    await waitFor(() => {
      assertDom(screen.getByRole('radio', { name: 'JSON' }), 'attribute', ['aria-checked', 'true'], false);
    });

    fireEvent.change(instanceFileInput!, {
      target: {
        files: [new File(['<profile><name>Ada</name></profile>'], 'profile.xml', { type: 'application/xml' })],
      },
    });
    await waitFor(() => {
      assertDom(screen.getByRole('radio', { name: 'XML' }), 'attribute', ['aria-checked', 'true'], false);
    });
  });

  it('Save Intermediate includes definition maps in downloaded schema', async () => {
    const draft7WithDefinitions = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      properties: {
        concurrency: { $ref: '#/definitions/concurrency' }
      },
      definitions: {
        concurrency: {
          type: 'object',
          properties: {
            group: { type: 'string' }
          },
          required: ['group']
        }
      }
    } as any;

    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft7WithDefinitions));

    const OriginalBlob = (global as any).Blob;
    class MockBlob {
      private readonly textValue: string;
      readonly type: string;
      readonly size: number;
      constructor(parts: any[], options?: { type?: string }) {
        this.textValue = (parts || []).map((p) => (typeof p === 'string' ? p : String(p))).join('');
        this.type = options?.type || '';
        this.size = this.textValue.length;
      }
      text() {
        return Promise.resolve(this.textValue);
      }
    }
    (global as any).Blob = MockBlob as any;

    const originalAnchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = mockFunction();

    const originalCreateObjectURL = (URL as any).createObjectURL;
    const originalRevokeObjectURL = (URL as any).revokeObjectURL;
    const createObjectURLSpy = mockFunction(() => 'blob:mock-schema');
    const revokeObjectURLSpy = mockFunction(() => {});
    (URL as any).createObjectURL = createObjectURLSpy;
    (URL as any).revokeObjectURL = revokeObjectURLSpy;

    render(<Workbench />);

    await waitFor(() => {
      const badge = screen.getByTestId('schema-source-badge');
      assertDom(badge, 'text-content', /resolved/i, false);
    });

    // Open the Schema menu in the menu bar via pointer interaction (Radix Menubar uses pointerdown)
    const schemaTrigger = screen.getByRole('menuitem', { name: /^Schema$/ });
    fireEvent.pointerDown(schemaTrigger, { bubbles: true, cancelable: true });

    const saveIntermediate = await screen.findByRole('menuitem', { name: /Save Intermediate/i });
    fireEvent.click(saveIntermediate);

    await waitFor(async () => {
      assertCalled(createObjectURLSpy, false);
      const firstArg = (createObjectURLSpy.mock.calls[0] as any)[0] as Blob;
      assertBoolean(firstArg !== undefined, true, false);
      const text = await firstArg?.text();
      assertContains(text, '"definitions"');
      assertContains(text, '"concurrency"');
    });

    (URL as any).createObjectURL = originalCreateObjectURL;
    (URL as any).revokeObjectURL = originalRevokeObjectURL;
    HTMLAnchorElement.prototype.click = originalAnchorClick;
    (global as any).Blob = OriginalBlob;
  });

  it('clears persisted local storage from dev schema menu action', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(unresolved));
    localStorage.setItem('schema-sculptor-instance', JSON.stringify({ foo: 'bar' }));
    localStorage.setItem('schema-sculptor-deref-complete', JSON.stringify({ ts: Date.now() }));
    localStorage.setItem('schema-sculptor-deref-error', JSON.stringify({ message: 'x' }));
    localStorage.setItem('json-instance-variants:v1:test', JSON.stringify({}));

    render(<Workbench />);

    const schemaTrigger = screen.getByRole('menuitem', { name: /^Schema$/ });
    fireEvent.pointerDown(schemaTrigger, { bubbles: true, cancelable: true });

    const clearStorageItem = await screen.findByRole('menuitem', { name: /Clear local storage \(dev\)/i });
    fireEvent.click(clearStorageItem);

    await waitFor(() => {
      assertEqual(localStorage.getItem(STORAGE_KEY), null, false, false);
      assertEqual(localStorage.getItem('schema-sculptor-instance'), null, false, false);
      assertEqual(localStorage.getItem('schema-sculptor-deref-complete'), null, false, false);
      assertEqual(localStorage.getItem('schema-sculptor-deref-error'), null, false, false);
      assertEqual(localStorage.getItem('json-instance-variants:v1:test'), null, false, false);
    });
  });

  it('XML instance form hides root pills and the default-instance menu selects a root', async () => {
    const xmlSchemaMetadata = fs.readFileSync(path.join(process.cwd(), 'public', 'schemas', 'XMLSchema.xsd'), 'utf-8');
    const demoXsd = `<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
           xmlns:tns="http://example.com/demo"
           targetNamespace="http://example.com/demo"
           elementFormDefault="qualified"
           attributeFormDefault="unqualified">
  <xs:complexType name="PersonType">
    <xs:sequence>
      <xs:element name="firstName" type="xs:string" />
    </xs:sequence>
  </xs:complexType>
  <xs:complexType name="EmployeeType">
    <xs:complexContent>
      <xs:extension base="tns:PersonType">
        <xs:sequence>
          <xs:element name="employeeNumber" type="xs:string" />
        </xs:sequence>
      </xs:extension>
    </xs:complexContent>
  </xs:complexType>
  <xs:complexType name="NoteType">
    <xs:simpleContent>
      <xs:extension base="xs:string" />
    </xs:simpleContent>
  </xs:complexType>
  <xs:element name="abstractRoot" abstract="true" />
  <xs:element name="person" type="tns:PersonType" />
  <xs:element name="employee" type="tns:EmployeeType" />
  <xs:element name="substitutedPerson" type="tns:PersonType" substitutionGroup="tns:abstractRoot" />
  <xs:element name="note" type="tns:NoteType" />
</xs:schema>`;

    const originalFetch = global.fetch;
    const fetchMock = mockFunction(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : String((input as Request).url);

      if (url === '/schemas/XMLSchema.xsd') {
        return {
          ok: true,
          text: async () => xmlSchemaMetadata,
        } as Response;
      }

      if (url === '/schemas/xml-form-controls-demo.xsd') {
        return {
          ok: true,
          text: async () => demoXsd,
        } as Response;
      }

      if (url === '/api/schema/default-instance') {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const root = body.rootElementName || 'person';
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          json: async () => ({ xml: `<${root} xmlns="http://example.com/demo"></${root}>`, warnings: [] }),
          text: async () => '',
        } as Response;
      }

      return {
        ok: false,
        status: 404,
        statusText: 'Not Found',
        text: async () => 'Not Found',
      } as Response;
    });

    (global as any).fetch = fetchMock;

    try {
      render(<Workbench />);

      const xmlToggle = screen.getByRole('radio', { name: /^XML$/i });
      fireEvent.click(xmlToggle);

      const schemaFormTab = await screen.findByRole('button', { name: /Schema Form/i });
      fireEvent.click(schemaFormTab);

      const loadDemoButton = await screen.findByRole('button', { name: /Load demo controls XSD/i });
      fireEvent.click(loadDemoButton);

      await waitFor(() => {
        assertCalledWith(fetchMock, ['/api/schema/default-instance', anything()], false);
      });

      fetchMock.mock.resetCalls();

      const instanceFormTab = await screen.findByRole('button', { name: /Instance Form/i });
      fireEvent.click(instanceFormTab);

      assertDom(screen.queryByRole('button', { name: /^\+\s*person\b/i }), 'in-document', undefined, true);
      assertDom(screen.queryByRole('button', { name: /^\+\s*employee\b/i }), 'in-document', undefined, true);
      assertDom(screen.queryByRole('button', { name: /^\+\s*note\b/i }), 'in-document', undefined, true);

      const xmlMenuTrigger = screen.getByRole('menuitem', { name: 'XML Doc' });
      fireEvent.pointerDown(xmlMenuTrigger, { bubbles: true, cancelable: true });

      const generateDefaultItem = await screen.findByRole('menuitem', { name: /Generate Default Instance/i });
      fireEvent.pointerMove(generateDefaultItem, { bubbles: true });
      fireEvent.click(generateDefaultItem);

      assertDom(screen.queryByRole('menuitem', { name: /^abstractRoot$/i }), 'in-document', undefined, true);
      assertDom(await screen.findByRole('menuitem', { name: /^substitutedPerson$/i }), 'in-document', undefined, false);

      const employeeMenuItem = await screen.findByRole('menuitem', { name: /^employee$/i });
      fireEvent.click(employeeMenuItem);

      await waitFor(() => {
        assertCalledWith(fetchMock, ['/api/schema/default-instance', anything()], false);
      });

      const apiCall = fetchMock.mock.calls.find((call) => call[0] === '/api/schema/default-instance');
      assertBoolean(apiCall, true, false);

      const requestBody = JSON.parse(String((apiCall as any)[1]?.body || '{}'));
      assertEqual(requestBody.rootElementName, 'employee', false, false);
    } finally {
      (global as any).fetch = originalFetch;
    }
  });

  it('excludes members of abstract XSLT child groups from roots but keeps other concrete globals', async () => {
    const xsltSchema = fs.readFileSync(path.join(process.cwd(), 'public', 'schemas', 'schema-for-xslt20.xsd'), 'utf-8');
    const xmlSchemaMetadata = fs.readFileSync(path.join(process.cwd(), 'public', 'schemas', 'XMLSchema.xsd'), 'utf-8');
    localStorage.setItem('schema-sculptor-markup-language', 'xml');
    localStorage.setItem('schema-sculptor-schema-xml', JSON.stringify(parseMarkup(xsltSchema, 'xml')));

    const originalFetch = global.fetch;
    const fetchMock = mockFunction(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : String((input as Request).url);
      if (url === '/schemas/XMLSchema.xsd') {
        return { ok: true, text: async () => xmlSchemaMetadata } as Response;
      }
      if (url === '/api/schema/default-instance') {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          json: async () => ({
            xml: `<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="2.0"/>`,
            warnings: [],
          }),
          text: async () => '',
        } as Response;
      }
      return {
        ok: false,
        status: 404,
        statusText: 'Not Found',
        text: async () => 'Not Found',
      } as Response;
    });

    (global as any).fetch = fetchMock;
    try {
      render(<Workbench />);

      await waitFor(() => {
        const call = fetchMock.mock.calls.find((entry) => entry[0] === '/api/schema/default-instance');
        assertBoolean(call, true, false);
        assertEqual(JSON.parse(String((call as any)[1]?.body || '{}')).rootElementName, 'stylesheet', false, false);
      });

      const xmlMenuTrigger = screen.getByRole('menuitem', { name: 'XML Doc' });
      fireEvent.pointerDown(xmlMenuTrigger, { bubbles: true, cancelable: true });
      const generateDefaultItem = await screen.findByRole('menuitem', { name: /Generate Default Instance/i });
      fireEvent.pointerMove(generateDefaultItem, { bubbles: true });
      fireEvent.click(generateDefaultItem);

      assertDom(await screen.findByRole('menuitem', { name: /^stylesheet$/i }), 'in-document', undefined, false);
      assertDom(screen.getByRole('menuitem', { name: /^transform$/i }), 'in-document', undefined, false);
      assertDom(screen.queryByRole('menuitem', { name: /^analyze-string$/i }), 'in-document', undefined, true);
      assertDom(screen.getByRole('menuitem', { name: /^variable$/i }), 'in-document', undefined, false);
      assertDom(screen.queryByRole('menuitem', { name: /^declaration$/i }), 'in-document', undefined, true);
      assertDom(screen.queryByRole('menuitem', { name: /^instruction$/i }), 'in-document', undefined, true);

      const menuItems = screen.getAllByRole('menuitem');
      const stylesheetIndex = menuItems.findIndex((item) => item.textContent?.trim() === 'stylesheet');
      const paramIndex = menuItems.findIndex((item) => item.textContent?.trim() === 'param');
      assertComparison(stylesheetIndex, 0, '>=', false);
      assertComparison(paramIndex, stylesheetIndex, '>', false);
    } finally {
      (global as any).fetch = originalFetch;
    }
  });

  it('Schema Form keeps ColorType enumerations visible after loading demo XSD', { timeout: 30000 }, async () => {
    const xmlSchemaMetadata = fs.readFileSync(path.join(process.cwd(), 'public', 'schemas', 'XMLSchema.xsd'), 'utf-8');
    const demoXsd = fs.readFileSync(path.join(process.cwd(), 'public', 'schemas', 'xml-form-controls-demo.xsd'), 'utf-8');

    const originalFetch = global.fetch;
    const fetchMock = mockFunction(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : String((input as Request).url);

      if (url === '/schemas/XMLSchema.xsd') {
        return {
          ok: true,
          text: async () => xmlSchemaMetadata,
        } as Response;
      }

      if (url === '/schemas/xml-form-controls-demo.xsd') {
        return {
          ok: true,
          text: async () => demoXsd,
        } as Response;
      }

      if (url === '/api/schema/default-instance') {
        return {
          ok: false,
          status: 500,
          statusText: 'Internal Server Error',
          json: async () => ({ xml: '', warnings: [] }),
          text: async () => '',
        } as Response;
      }

      return {
        ok: false,
        status: 404,
        statusText: 'Not Found',
        text: async () => 'Not Found',
      } as Response;
    });

    (global as any).fetch = fetchMock;

    try {
      render(<Workbench />);

      fireEvent.click(screen.getByRole('radio', { name: /^XML$/i }));
      fireEvent.click(await screen.findByRole('button', { name: /Schema Form/i }));

      const loadButtons = await screen.findAllByRole('button', { name: /Load demo controls XSD/i });
      fireEvent.click(loadButtons[0]);

      await waitFor(() => {
        assertCalledWith(fetchMock, ['/schemas/xml-form-controls-demo.xsd'], false);
      });

      const rootTag = await screen.findByTestId('xml-tag-xs_schema');
      const rootHeader = rootTag.parentElement?.parentElement;
      const rootToggle = rootHeader?.querySelector('button') as HTMLButtonElement | null;
      const rootIconClass = rootToggle?.querySelector('svg')?.getAttribute('class') || '';
      if (rootToggle && rootIconClass.includes('chevron-right')) {
        fireEvent.click(rootToggle);
      }

      const colorTypeChip = await screen.findByText('ColorType', { exact: true });
      fireEvent.click(within(colorTypeChip.parentElement!).getByRole('button', { name: 'Expand' }));
      const colorTypeName = await screen.findByDisplayValue('ColorType');
      const colorTypeEditor = colorTypeName.closest('form')!.parentElement!.parentElement!;

      for (let depth = 0; depth < 5; depth += 1) {
        const expanders = within(colorTypeEditor).queryAllByRole('button', { name: 'Expand' });
        if (expanders.length === 0) break;
        expanders.forEach(button => fireEvent.click(button));
      }

      await waitFor(() => {
        for (const color of ['red', 'green', 'blue']) {
          assertDom(within(colorTypeEditor).getByDisplayValue(color), 'visible', undefined, false);
        }
        assertDom(within(colorTypeEditor).queryByText(/Enumeration Values/), 'in-document', undefined, true);
      });
    } finally {
      (global as any).fetch = originalFetch;
    }
  });

});
