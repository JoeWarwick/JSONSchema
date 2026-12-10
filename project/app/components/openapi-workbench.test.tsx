import { afterEach, beforeEach, describe, it } from 'node:test';
import { mock } from 'node:test';
import { assertCalled, assertCalledTimes, assertCalledWith, assertContains, assertDom, assertEqual, assertLength, assertPartial, mockFunction, mockMethod } from '~/test/node-test-helpers';
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { contentFingerprint, createWorkbench, parseWorkspace, WORKSPACE_STORAGE_KEY } from '../state/workspace';
import { emptyOpenApi, newApiEndpoint, OPENAPI_STORAGE_KEY, parseOpenApi } from '../utils/openapi';


const OpenApiPreview = ({ document }: { document: Record<string, unknown> }) =>
  React.createElement('div', { 'data-testid': 'swagger-preview' }, JSON.stringify(document));
mock.module(new URL('./openapi-preview.tsx', import.meta.url).href, {
  defaultExport: OpenApiPreview,
});
const { default: WorkspaceRoute } = await import('../routes/workbench');

function setup() {
  const entity = createWorkbench('erd', 'entity', 'Shop');
  entity.entries['schema-sculptor-erd'] = JSON.stringify({
    tables: [{ id: 'Products', name: 'Products', clrName: 'Product', navigations: [], columns: [
      { name: 'Id', type: 'int', isPrimaryKey: true, isNullable: false, isForeignKey: false },
      { name: 'Name', type: 'string', isPrimaryKey: false, isNullable: false, isForeignKey: false },
    ] }], relationships: [], sourceFiles: [], diagnostics: [],
  });
  const schema = createWorkbench('json', 'schema', 'Receipt');
  schema.entries['schema-sculptor-schema'] = '{"type":"object","properties":{"receipt":{"type":"string"}}}';
  entity.savedContent = contentFingerprint(entity);
  schema.savedContent = contentFingerprint(schema);
  const api = createWorkbench('openapi', 'api', 'Store API');
  localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({
    version: 1, activeId: api.id, workbenches: [entity, schema, api],
  }));
}

async function addSource(id: string) {
  fireEvent.change(screen.getByLabelText('Workspace source'), { target: { value: id } });
  fireEvent.click(screen.getByRole('button', { name: 'Add source' }));
  await waitFor(() => assertDom(screen.getByRole('button', { name: 'Add source' }), 'disabled', undefined, true));
}

describe('OpenAPI workbench', () => {
  const originalFetch = global.fetch;
  beforeEach(() => {
    localStorage.clear(); setup();
    global.fetch = mockFunction(async () => ({ ok: false, status: 404, text: async () => '{"title":"Not found"}' } as Response));
  });
  afterEach(() => { global.fetch = originalFetch; });

  it('creates CRUD proposals from an ERD, adds optional schemas, edits bindings, exports JSON/YAML and restores state', async () => {
    const view = render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'API Design' });
    assertDom(screen.queryByRole('tab', { name: 'Mapping' }), 'in-document', undefined, true);
    assertDom(screen.queryByRole('button', { name: 'Entity Graph' }), 'in-document', undefined, true);
    await addSource('entity');
    assertLength(screen.getAllByRole('group', { name: /^Endpoint \d+/ }), 5, false);
    assertDom(screen.getByText(/CRUD routes are proposals/), 'in-document', undefined, false);
    await addSource('schema');
    const create = within(screen.getByRole('group', { name: 'Endpoint 2' }));
    fireEvent.change(create.getByLabelText('Response schema'), { target: { value: 'Receipt' } });
    fireEvent.change(screen.getByLabelText('API title'), { target: { value: 'Shop Service' } });
    fireEvent.click(screen.getByRole('tab', { name: /^JSON$/ }));
    const json = screen.getByLabelText<HTMLTextAreaElement>('Generated OpenAPI document').value;
    assertPartial(JSON.parse(json), {
      openapi: '3.1.0', info: { title: 'Shop Service' },
      paths: { '/Products': { post: { responses: { '201': { content: { 'application/json': { schema: { $ref: '#/components/schemas/Receipt' } } } } } } } },
    }, false);
    const createObjectURL = URL.createObjectURL;
    const revokeObjectURL = URL.revokeObjectURL;
    const createObjectURLMock = mockFunction(() => 'blob:api');
    const revokeObjectURLMock = mockFunction();
    URL.createObjectURL = createObjectURLMock;
    URL.revokeObjectURL = revokeObjectURLMock;
    const click = mockMethod(HTMLAnchorElement.prototype, 'click').mock.mockImplementation(() => {});
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Export OpenAPI JSON...' }));
      assertCalled(click, false);
      assertCalledWith(revokeObjectURLMock, ['blob:api'], false);
      fireEvent.click(screen.getByRole('tab', { name: /^YAML$/ }));
      assertContains(screen.getByLabelText<HTMLTextAreaElement>('Generated OpenAPI document').value, 'openapi: 3.1.0');
      fireEvent.click(screen.getByRole('button', { name: 'Export OpenAPI YAML...' }));
      assertCalledTimes(click, 2, false);
    } finally {
      click.mock.restore(); URL.createObjectURL = createObjectURL; URL.revokeObjectURL = revokeObjectURL;
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Swagger Preview' }));
    assertDom(await screen.findByTestId('swagger-preview'), 'text-content', 'Shop Service', false);
    await waitFor(() => {
      const saved = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      const definition = parseOpenApi(saved.workbenches[2].entries[OPENAPI_STORAGE_KEY]);
      assertLength(definition.sources, 2, false);
      assertEqual(definition.endpoints[1].responseSchema, 'Receipt', false, false);
    });
    view.unmount();
    render(<WorkspaceRoute />);
    assertDom(await screen.findByTestId('swagger-preview'), 'text-content', 'Shop Service', false);
  });

  it('fills the API design from an OpenAPI document selected as a workspace source', async () => {
    const workspace = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
    workspace.workbenches[1].entries['schema-sculptor-schema'] = JSON.stringify({
      openapi: '3.0.1',
      info: { title: 'Imported API', version: '2', description: 'Imported description' },
      servers: [{ url: 'https://api.example.test/v2' }],
      paths: {
        '/items/{itemId}': {
          get: {
            operationId: 'getItem',
            summary: 'Get an item',
            parameters: [
              { name: 'itemId', in: 'path', required: true, schema: { type: 'integer' } },
              { name: 'verbose', in: 'query', required: false, schema: { type: 'boolean' } },
            ],
            responses: {
              '200': {
                description: 'Item found',
                content: { 'application/json': { schema: { $ref: '#/components/schemas/Item' } } },
              },
            },
          },
        },
      },
      components: { schemas: { Item: { type: 'object', properties: { id: { type: 'integer' } } } } },
    });
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(workspace));
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'API Design' });
    await addSource('schema');

    assertDom(screen.getByLabelText('API title'), 'value', 'Imported API', false);
    assertDom(screen.getByLabelText('API version'), 'value', '2', false);
    assertDom(screen.getByLabelText('Server URL (optional)'), 'value', 'https://api.example.test/v2', false);
    assertLength(screen.getAllByRole('group', { name: /^Endpoint \d+/ }), 1, false);
    const endpoint = within(screen.getByRole('group', { name: 'Endpoint 1' }));
    assertDom(endpoint.getByLabelText('Path'), 'value', '/items/{itemId}', false);
    assertDom(endpoint.getByLabelText('Operation ID'), 'value', 'getItem', false);
    assertDom(endpoint.getByLabelText('Response schema'), 'value', 'Item', false);
    fireEvent.click(screen.getByRole('tab', { name: /^JSON$/ }));
    assertPartial(JSON.parse(screen.getByLabelText<HTMLTextAreaElement>('Generated OpenAPI document').value), {
      paths: { '/items/{itemId}': { get: { parameters: [
        { name: 'itemId', in: 'path', required: true },
        { name: 'verbose', in: 'query', required: false },
      ] } } },
      components: { schemas: { Item: { type: 'object' } } },
    }, false);
  });

  it('retains snapshots when sources close and blocks missing schema bindings until repaired', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'API Design' });
    await addSource('schema');
    fireEvent.click(screen.getByRole('button', { name: 'Add endpoint' }));
    fireEvent.change(screen.getByLabelText('Response schema'), { target: { value: 'Receipt' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close Receipt' }));
    assertDom(await screen.findByText(/Source closed/), 'in-document', undefined, false);
    fireEvent.click(screen.getByRole('button', { name: 'Remove source Receipt' }));
    assertDom(screen.getByRole('alert'), 'text-content', 'missing schema', false);
    assertDom(screen.getByLabelText('Response schema'), 'value', 'Receipt', false);
    fireEvent.click(screen.getByRole('tab', { name: /^JSON$/ }));
    assertDom(screen.getByRole('button', { name: 'Export OpenAPI JSON...' }), 'disabled', undefined, false);
    fireEvent.click(screen.getByRole('tab', { name: 'API Design' }));
    fireEvent.change(screen.getByLabelText('Response schema'), { target: { value: '' } });
    assertDom(screen.queryByRole('alert'), 'in-document', undefined, true);
  });

  it('edits component snapshots without modifying original schema workbenches and rejects invalid schema edits', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'API Design' });
    await addSource('schema');
    fireEvent.click(screen.getByRole('tab', { name: /^Schemas$/ }));
    fireEvent.change(screen.getByLabelText('Receipt'), { target: { value: '{broken' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply Receipt' }));
    assertDom(screen.getByRole('alert'), 'in-document', undefined, false);
    fireEvent.change(screen.getByLabelText('Receipt'), { target: { value: '{"type":"boolean"}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply Receipt' }));
    assertDom(screen.queryByRole('alert'), 'in-document', undefined, true);
    await waitFor(() => {
      const saved = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      assertEqual(parseOpenApi(saved.workbenches[2].entries[OPENAPI_STORAGE_KEY]).sources[0].schemas.Receipt, { type: 'boolean' }, true, false);
      assertContains(saved.workbenches[1].entries['schema-sculptor-schema'], 'receipt');
    });
  });

  it('adds OpenAPI via File > New with independent editor tabs', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'API Design' });
    fireEvent.pointerDown(screen.getByRole('menuitem', { name: /^File$/ }), { button: 0 });
    fireEvent.keyDown(await screen.findByRole('menuitem', { name: /^New$/ }), { key: 'ArrowRight' });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'OpenAPI Workbench' }));
    assertDom(screen.getByRole('tab', { name: /OPENAPI OpenAPI 1/ }), 'attribute', ['aria-selected', 'true'], false);
    assertDom(within(screen.getByRole('tabpanel', { name: 'API Design' })).getByLabelText('API title'), 'value', 'My API', false);
  });

  it('generates a request form from an endpoint and keeps its editable payload after source changes', async () => {
    const view = render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'API Design' });
    await addSource('entity');
    assertDom(within(screen.getByRole('group', { name: 'Endpoint 1' })).getByRole('button', { name: 'Generate form' }), 'disabled', undefined, false);
    fireEvent.click(within(screen.getByRole('group', { name: 'Endpoint 2' })).getByRole('button', { name: 'Generate form' }));
    assertDom(await screen.findByRole('tab', { name: /JSON POST \/Products request/ }), 'attribute', ['aria-selected', 'true'], false);
    assertDom(await screen.findByRole('heading', { name: 'Instance Form' }), 'in-document', undefined, false);
    assertDom(screen.queryByRole('status'), 'in-document', undefined, true);
    fireEvent.focus(screen.getByRole('button', { name: 'Help' }));
    assertDom(await screen.findByRole('tooltip'), 'text-content', 'Contract snapshot is current', false);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Help' }), { key: 'Escape' });
    const nameField = await within(screen.getByRole('tabpanel')).findByPlaceholderText('Enter value...');
    fireEvent.change(nameField, { target: { value: 'Widget' } });
    fireEvent.blur(nameField);
    fireEvent.click(screen.getByRole('button', { name: 'JSON Input' }));
    const input = await within(screen.getByRole('tabpanel')).findByPlaceholderText('Paste your JSON here...');
    assertPartial(JSON.parse((input as HTMLTextAreaElement).value), { Name: 'Widget' }, false);
    fireEvent.change(input, { target: { value: '{"Id":4,"Name":"Widget"}' } });
    await waitFor(() => {
      const saved = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      assertLength(saved.workbenches, 4, false);
      assertContains(saved.workbenches[3].entries['schema-sculptor-instance-json'], 'Widget');
    });
    fireEvent.click(screen.getByRole('tab', { name: /OPENAPI Store API/ }));
    fireEvent.change(within(screen.getByRole('group', { name: 'Endpoint 2' })).getByLabelText('Path'), { target: { value: '/catalog' } });
    fireEvent.click(screen.getByRole('tab', { name: /JSON POST \/Products request/ }));
    await waitFor(() => assertDom(screen.getByRole('status'), 'text-content', 'source contract has changed', false));
    assertDom(within(screen.getByRole('tabpanel')).getByPlaceholderText('Paste your JSON here...'), 'value', '{"Id":4,"Name":"Widget"}', false);
    view.unmount();
    render(<WorkspaceRoute />);
    assertDom(await screen.findByRole('status'), 'text-content', 'source contract has changed', false);
    assertDom(await within(screen.getByRole('tabpanel')).findByPlaceholderText('Paste your JSON here...'), 'value', '{"Id":4,"Name":"Widget"}', false);
    fireEvent.click(screen.getByRole('button', { name: 'Close Store API' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    assertDom(await screen.findByRole('status'), 'text-content', 'closed', false);
    assertDom(within(screen.getByRole('tabpanel')).getByPlaceholderText('Paste your JSON here...'), 'value', '{"Id":4,"Name":"Widget"}', false);
  });

  it('renders reusable component fields and saves edits from the generated form', async () => {
    const workspace = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
    workspace.workbenches[2].entries[OPENAPI_STORAGE_KEY] = JSON.stringify({
      ...emptyOpenApi(),
      sources: [{
        id: 'models', workbenchId: 'schema', name: 'Models', format: 'schema', revision: '', diagnostics: [], proposals: [],
        schemas: {
          Request: { type: 'object', properties: { address: { $ref: '#/components/schemas/Address' } } },
          Address: { type: 'object', properties: { city: { type: 'string' } } },
        },
      }],
      endpoints: [{ ...newApiEndpoint(), method: 'post', path: '/addresses', requestSchema: 'Request' }],
    });
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(workspace));
    render(<WorkspaceRoute />);
    fireEvent.click(await screen.findByRole('button', { name: 'Generate form' }));
    assertDom(await screen.findByRole('heading', { name: 'Instance Form' }), 'in-document', undefined, false);
    const city = await within(screen.getByRole('tabpanel')).findByPlaceholderText('Enter value...');
    fireEvent.change(city, { target: { value: 'Sydney' } });
    fireEvent.blur(city);
    fireEvent.click(screen.getByRole('button', { name: 'JSON Input' }));
    const input = await within(screen.getByRole('tabpanel')).findByPlaceholderText('Paste your JSON here...');
    assertEqual(JSON.parse((input as HTMLTextAreaElement).value), { address: { city: 'Sydney' } }, true, false);
    await waitFor(() => {
      const saved = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      assertEqual(JSON.parse(saved.workbenches[3].entries['schema-sculptor-instance-json']), { address: { city: 'Sydney' } }, true, false);
    });
  });

  it('refreshes changed sources without overwriting endpoint edits or duplicating proposals', async () => {
    const view = render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'API Design' });
    await addSource('entity');
    const first = within(screen.getByRole('group', { name: 'Endpoint 1' }));
    fireEvent.change(first.getByLabelText('Path'), { target: { value: '/custom-products' } });
    await waitFor(() => {
      const saved = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      assertEqual(parseOpenApi(saved.workbenches[2].entries[OPENAPI_STORAGE_KEY]).endpoints[0].path, '/custom-products', false, false);
    });
    view.unmount();
    const saved = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
    const model = JSON.parse(saved.workbenches[0].entries['schema-sculptor-erd']);
    model.tables[0].columns.push({ name: 'Price', type: 'decimal', isNullable: false, isPrimaryKey: false, isForeignKey: false });
    saved.workbenches[0].entries['schema-sculptor-erd'] = JSON.stringify(model);
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(saved));
    render(<WorkspaceRoute />);
    assertDom(await screen.findByText(/Source has changed/), 'in-document', undefined, false);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh snapshot' }));
    await waitFor(() => assertDom(screen.queryByText(/Source has changed/), 'in-document', undefined, true));
    assertLength(screen.getAllByRole('group', { name: /^Endpoint \d+/ }), 5, false);
    assertDom(within(screen.getByRole('group', { name: 'Endpoint 1' })).getByLabelText('Path'), 'value', '/custom-products', false);
    fireEvent.click(screen.getByRole('tab', { name: /^JSON$/ }));
    assertContains(screen.getByLabelText<HTMLTextAreaElement>('Generated OpenAPI document').value, '"Price"');
  });
});
