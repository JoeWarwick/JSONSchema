import { afterEach, beforeEach, describe, it } from 'node:test';
import { assertContains, assertDom, assertEqual, assertLength, mockFunction } from '~/test/node-test-helpers';
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import WorkspaceRoute from '../routes/workbench';
import { contentFingerprint, createWorkbench, parseWorkspace, WORKSPACE_STORAGE_KEY } from '../state/workspace';
import { flattenTransformNodes, OUTPUT_BUNDLE_NAMESPACE, parseTransform, TRANSFORM_STORAGE_KEY, xmlStructure } from '../utils/transform';

const inputXml = '<orders><order id="7"><name>Alice</name></order><order id="8"><name>Bob</name></order></orders>';
const targetXml = '<invoices><invoice code=""><customer/></invoice><invoice code=""><customer/></invoice></invoices>';

function setupWorkspace() {
  const source = createWorkbench('xml', 'orders', 'Orders');
  source.entries['schema-sculptor-instance-xml'] = inputXml;
  source.savedContent = contentFingerprint(source);
  const target = createWorkbench('xml', 'invoices', 'Invoices');
  target.entries['schema-sculptor-instance-xml'] = targetXml;
  target.savedContent = contentFingerprint(target);
  const transform = createWorkbench('transform', 'transform', 'Order mapping');
  localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({
    version: 1, activeId: transform.id, workbenches: [source, target, transform],
  }));
}

function selectMapping(source: string, target: string, mode = 'value', templateMode?: string) {
  const sourceNode = flattenTransformNodes(xmlStructure(inputXml)).find(node => node.label === source)!;
  const targetNode = flattenTransformNodes(xmlStructure(targetXml)).find(node => node.label === target)!;
  fireEvent.change(screen.getByLabelText('Operation'), { target: { value: mode } });
  fireEvent.change(screen.getByLabelText('Source field'), { target: { value: sourceNode.id } });
  fireEvent.change(screen.getByLabelText('Target field'), { target: { value: targetNode.id } });
  if (templateMode !== undefined) fireEvent.change(screen.getByLabelText('Template mode'), { target: { value: templateMode } });
  fireEvent.click(screen.getByRole('button', { name: 'Add mapping' }));
}

async function selectSources() {
  fireEvent.change(screen.getByLabelText('Source datasource'), { target: { value: 'orders' } });
  await waitFor(() => assertDom(screen.getByLabelText('Source datasource'), 'disabled', undefined, true));
  fireEvent.change(screen.getByLabelText('Target datasource'), { target: { value: 'invoices' } });
  await waitFor(() => assertDom(screen.getByLabelText('Target datasource'), 'disabled', undefined, true));
}

describe('Transform workbench', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    setupWorkspace();
    global.fetch = mockFunction(async () => ({
      ok: false, status: 404, text: async () => '{"title":"Not found"}',
    } as Response));
  });

  afterEach(() => { global.fetch = originalFetch; });

  it('uses workspace datasources, generates XSLT, runs preview and preserves mappings after refresh', async () => {
    const view = render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    assertDom(screen.queryByRole('button', { name: 'Entity Graph' }), 'in-document', undefined, true);
    assertDom(screen.queryByText(/Map leaf fields, attributes, constants/), 'in-document', undefined, true);
    fireEvent.focus(screen.getByRole('button', { name: 'Help: Mapping rules' }));
    assertDom(await screen.findByRole('tooltip'), 'text-content', 'Map leaf fields', false);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Help: Mapping rules' }), { key: 'Escape' });
    await selectSources();
    selectMapping('order', 'invoice', 'repeat', 'invoice-output');
    selectMapping('@id', '@code');
    selectMapping('name', 'customer');
    fireEvent.click(screen.getByRole('tab', { name: 'XSLT' }));
    assertContains(screen.getByLabelText<HTMLTextAreaElement>('Generated stylesheet').value, '<xsl:apply-templates');
    assertContains(screen.getByLabelText<HTMLTextAreaElement>('Generated stylesheet').value, 'mode="invoice-output"');
    assertDom(screen.getByRole('button', { name: 'Export XSLT...' }), 'disabled', undefined, true);
    fireEvent.click(screen.getByRole('tab', { name: 'Input / Transform / Result' }));
    assertDom(screen.getByLabelText('Input XML'), 'value', inputXml, false);

    const preview = mockFunction<(...args: Parameters<typeof fetch>) => Promise<Response>>(async () => ({
      ok: true, status: 200,
      text: async () => '{"xml":"<invoices><invoice code=\\"7\\"><customer>Alice</customer></invoice></invoices>"}',
    } as Response));
    global.fetch = preview;
    fireEvent.click(screen.getByRole('button', { name: 'Run Transform' }));
    await waitFor(() => assertContains(screen.getByLabelText<HTMLTextAreaElement>('Result XML').value, 'Alice'));
    assertEqual(preview.mock.calls[0][0], '/api/transform/preview', false, false);
    assertContains(JSON.parse(preview.mock.calls[0][1]!.body as string).stylesheet, 'mode="invoice-output"');
    fireEvent.change(screen.getByLabelText('Input XML'), { target: { value: '<orders/>' } });
    assertDom(screen.getByLabelText('Result XML'), 'value', '', false);
    await waitFor(() => {
      const workspace = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      const definition = parseTransform(workspace.workbenches[2].entries[TRANSFORM_STORAGE_KEY]);
      assertLength(definition.mappings, 3, false);
      assertEqual(definition.mappings[0].templateMode, 'invoice-output', false, false);
      assertEqual(definition.input, '<orders/>', false, false);
    });
    view.unmount();
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Input / Transform / Result' });
    assertDom(screen.getByLabelText('Input XML'), 'value', '<orders/>', false);
    fireEvent.click(screen.getByRole('tab', { name: 'Mapping' }));
    assertLength(screen.getAllByRole('button', { name: /Remove mapping/ }), 3, false);
    assertDom(screen.getByLabelText('Template mode for mapping 1'), 'value', 'invoice-output', false);
  });

  it('automatically maps unique exact field names after selecting both datasources', async () => {
    const workspace = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
    workspace.workbenches[0].entries['schema-sculptor-instance-xml'] =
      '<source><id>7</id><name>Alice</name><status>active</status></source>';
    workspace.workbenches[1].entries['schema-sculptor-instance-xml'] =
      '<target><id/><name/><Status/></target>';
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(workspace));

    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    await selectSources();
    await waitFor(() => assertLength(screen.getAllByRole('button', { name: /Remove mapping/ }), 2, false));
    const mappingRows = screen.getByRole('table').textContent ?? '';
    assertContains(mappingRows, 'id');
    assertContains(mappingRows, 'name');
    assertEqual(mappingRows.includes('status'), false, false, false);
  });

  it('persists separate output mappings and opens selected results in new workbenches without overwriting targets', async () => {
    const view = render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    await selectSources();
    selectMapping('order', 'invoice', 'repeat', 'records');
    selectMapping('name', 'customer');
    fireEvent.click(screen.getByRole('button', { name: 'Add output document' }));
    assertLength(screen.queryAllByRole('button', { name: /Remove mapping/ }), 0, false);
    fireEvent.change(screen.getByLabelText('Output name'), { target: { value: 'Second invoice' } });
    fireEvent.change(screen.getByLabelText('Target datasource'), { target: { value: 'invoices' } });
    await waitFor(() => assertDom(screen.getByLabelText('Target datasource'), 'disabled', undefined, true));
    selectMapping('order', 'invoice', 'repeat', 'records');
    selectMapping('@id', '@code');
    let outputId = '';
    await waitFor(() => {
      const workspace = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      const definition = parseTransform(workspace.workbenches[2].entries[TRANSFORM_STORAGE_KEY]);
      assertLength(definition.mappings, 2, false);
      assertLength(definition.outputs?.[0].mappings, 2, false);
      assertEqual(definition.outputs?.[0].name, 'Second invoice', false, false);
      outputId = definition.outputs![0].id;
    });
    view.unmount();
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    assertDom(screen.getByLabelText('Output document'), 'value', 'primary', false);
    fireEvent.change(screen.getByLabelText('Output document'), { target: { value: outputId } });
    assertDom(screen.getByLabelText('Output name'), 'value', 'Second invoice', false);
    assertLength(screen.getAllByRole('button', { name: /Remove mapping/ }), 2, false);
    global.fetch = mockFunction(async () => ({
      ok: true, status: 200,
      text: async () => JSON.stringify({ xml: `<b:outputs xmlns:b="${OUTPUT_BUNDLE_NAMESPACE}">
        <b:document id="primary"><invoices><invoice><customer>Alice</customer></invoice></invoices></b:document>
        <b:document id="${outputId}"><invoices><invoice code="7"/></invoices></b:document>
      </b:outputs>` }),
    } as Response));
    fireEvent.click(screen.getByRole('tab', { name: 'Input / Transform / Result' }));
    fireEvent.click(screen.getByRole('button', { name: 'Run Transform' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    assertLength(parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!).workbenches, 3, false);
    assertContains(screen.getByLabelText<HTMLTextAreaElement>('Result XML').value, 'code="7"');
    fireEvent.click(screen.getByRole('button', { name: 'Open results in new workbenches' }));
    fireEvent.change(screen.getByLabelText('Workbench name for output 1'), { target: { value: 'People output' } });
    fireEvent.change(screen.getByLabelText('Workbench name for output 2'), { target: { value: 'Codes output' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create workbenches' }));
    await waitFor(() => {
      const workspace = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      assertLength(workspace.workbenches, 5, false);
      assertEqual(workspace.activeId, 'transform', false, false);
      assertEqual(workspace.workbenches[0].entries['schema-sculptor-instance-xml'], inputXml, false, false);
      assertEqual(workspace.workbenches[1].entries['schema-sculptor-instance-xml'], targetXml, false, false);
      assertEqual(workspace.workbenches[3].name, 'People output', false, false);
      assertContains(workspace.workbenches[3].entries['schema-sculptor-instance-xml'], 'Alice');
      assertEqual(workspace.workbenches[4].name, 'Codes output', false, false);
      assertContains(workspace.workbenches[4].entries['schema-sculptor-instance-xml'], 'code="7"');
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Mapping' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove output document' }));
    assertDom(screen.getByLabelText('Output document'), 'value', 'primary', false);
    assertLength(screen.getAllByRole('button', { name: /Remove mapping/ }), 2, false);
  });

  it('edits repeating-group modes inline, diagnoses invalid names and restores automatic modes when cleared', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    await selectSources();
    assertDom(screen.queryByLabelText('Template mode'), 'in-document', undefined, true);
    selectMapping('order', 'invoice', 'repeat');
    selectMapping('name', 'customer');
    assertDom(screen.queryByLabelText('Template mode for mapping 2'), 'in-document', undefined, true);
    fireEvent.change(screen.getByLabelText('Template mode for mapping 1'), { target: { value: 'invoice-list' } });
    fireEvent.click(screen.getByRole('tab', { name: 'XSLT' }));
    assertContains(screen.getByLabelText<HTMLTextAreaElement>('Generated stylesheet').value, 'mode="invoice-list"');
    fireEvent.click(screen.getByRole('tab', { name: 'Mapping' }));
    fireEvent.change(screen.getByLabelText('Template mode for mapping 1'), { target: { value: 'invalid mode' } });
    assertDom(screen.getByRole('status'), 'text-content', 'Invalid template mode', false);
    fireEvent.click(screen.getByRole('tab', { name: 'XSLT' }));
    assertDom(screen.getByRole('button', { name: 'Export XSLT...' }), 'disabled', undefined, false);
    assertDom(screen.getByRole('alert'), 'text-content', 'Invalid template mode', false);
    fireEvent.click(screen.getByRole('tab', { name: 'Input / Transform / Result' }));
    assertDom(screen.getByRole('button', { name: 'Run Transform' }), 'disabled', undefined, false);
    fireEvent.click(screen.getByRole('tab', { name: 'Mapping' }));
    fireEvent.change(screen.getByLabelText('Template mode for mapping 1'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('tab', { name: 'XSLT' }));
    assertContains(screen.getByLabelText<HTMLTextAreaElement>('Generated stylesheet').value, 'mode="mapping-1"');
    assertDom(screen.getByRole('button', { name: 'Export XSLT...' }), 'disabled', undefined, true);
  });

  it('continues using saved snapshots after datasource workbenches are closed', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    await selectSources();
    selectMapping('order', 'invoice', 'repeat');
    selectMapping('name', 'customer');
    fireEvent.click(screen.getByRole('button', { name: 'Close Orders' }));
    assertDom(await screen.findByText(/The file is closed/), 'in-document', undefined, false);
    fireEvent.click(screen.getByRole('tab', { name: 'XSLT' }));
    assertContains(screen.getByLabelText<HTMLTextAreaElement>('Generated stylesheet').value, 'customer');
  });

  it('creates collection workbenches from both datasources while retaining mappings and the original files', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    await selectSources();
    selectMapping('order', 'invoice', 'repeat', 'invoice');
    selectMapping('name', 'customer');
    fireEvent.click(screen.getAllByRole('button', { name: 'Create collection...' })[0]);
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Collection root name'), { target: { value: 'orderBatches' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create collection' }));
    assertDom(screen.getByRole('tab', { name: 'Mapping' }), 'attribute', ['aria-selected', 'true'], false);
    assertDom(screen.getByLabelText('Source datasource'), 'value', 'orders', true);
    fireEvent.click(screen.getAllByRole('button', { name: 'Create collection...' })[1]);
    fireEvent.change(screen.getByLabelText('Collection root name'), { target: { value: 'invoiceBatches' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create collection' }));
    assertDom(screen.getByLabelText('Target datasource'), 'value', 'invoices', true);
    fireEvent.click(screen.getByRole('tab', { name: 'XSLT' }));
    const xslt = screen.getByLabelText<HTMLTextAreaElement>('Generated stylesheet').value;
    assertContains(xslt, 'name="invoiceBatches"');
    assertContains(xslt, "local-name()='orderBatches'");
    assertContains(xslt, 'mode="invoice"');
    fireEvent.click(screen.getByRole('tab', { name: 'Input / Transform / Result' }));
    assertContains(screen.getByLabelText<HTMLTextAreaElement>('Input XML').value, '<orderBatches>');
    await waitFor(() => {
      const workspace = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      assertLength(workspace.workbenches, 5, false);
      assertEqual(workspace.workbenches[0].entries['schema-sculptor-instance-xml'], inputXml, false, false);
      assertEqual(workspace.workbenches[1].entries['schema-sculptor-instance-xml'], targetXml, false, false);
      const definition = parseTransform(workspace.workbenches[2].entries[TRANSFORM_STORAGE_KEY]);
      assertEqual(JSON.parse(definition.mappings[0].source)[0].name, 'orderBatches', false, false);
      assertEqual(JSON.parse(definition.mappings[0].target)[0].name, 'invoiceBatches', false, false);
    });
  });

  it('offers collection creation from the XML Schema menu and activates the new workbench', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    fireEvent.click(screen.getByRole('tab', { name: /XML Orders/ }));
    fireEvent.pointerDown(screen.getByRole('menuitem', { name: /^Schema$/ }), { button: 0 });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Create collection...' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create collection' }));
    assertDom(screen.getByRole('tab', { name: /XML orderss/ }), 'attribute', ['aria-selected', 'true'], false);
    await waitFor(() => {
      const workspace = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      assertContains(workspace.workbenches[3].entries['schema-sculptor-instance-xml'], '<orderss>');
    });
  });

  it('creates both collections together, rebases field mappings and adds a record template', async () => {
    const workspace = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
    const sourceXml = '<person><firstName>Alice</firstName><lastName>Smith</lastName></person>';
    const targetXml = '<employee><firstName/><lastName/></employee>';
    workspace.workbenches[0].entries['schema-sculptor-instance-xml'] = sourceXml;
    workspace.workbenches[1].entries['schema-sculptor-instance-xml'] = targetXml;
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(workspace));
    const view = render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    assertDom(screen.getByRole('button', { name: 'Create source + target collections...' }), 'disabled', undefined, false);
    await selectSources();
    for (const name of ['firstName', 'lastName']) {
      fireEvent.change(screen.getByLabelText('Source field'), { target: {
        value: flattenTransformNodes(xmlStructure(sourceXml)).find(node => node.label === name)!.id,
      } });
      fireEvent.change(screen.getByLabelText('Target field'), { target: {
        value: flattenTransformNodes(xmlStructure(targetXml)).find(node => node.label === name)!.id,
      } });
      fireEvent.click(screen.getByRole('button', { name: 'Add mapping' }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Create source + target collections...' }));
    assertDom(screen.getByLabelText('Source collection root name'), 'value', 'persons', false);
    assertDom(screen.getByLabelText('Target collection root name'), 'value', 'employees', false);
    fireEvent.click(screen.getByRole('button', { name: 'Create collections' }));
    assertDom(screen.getByRole('tab', { name: 'Mapping' }), 'attribute', ['aria-selected', 'true'], false);
    assertLength(screen.getAllByRole('button', { name: /Remove mapping/ }), 3, false);
    fireEvent.click(screen.getByRole('tab', { name: 'XSLT' }));
    const xslt = screen.getByLabelText<HTMLTextAreaElement>('Generated stylesheet').value;
    assertContains(xslt, 'name="employees"');
    assertContains(xslt, "local-name()='persons'");
    assertContains(xslt, '<xsl:apply-templates');
    assertContains(xslt, `select="*[local-name()='firstName'`);
    assertContains(xslt, `select="*[local-name()='lastName'`);
    await waitFor(() => {
      const saved = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      assertLength(saved.workbenches, 5, false);
      assertEqual(saved.activeId, 'transform', false, false);
      assertEqual(saved.workbenches[0].entries['schema-sculptor-instance-xml'], sourceXml, false, false);
      assertEqual(saved.workbenches[1].entries['schema-sculptor-instance-xml'], targetXml, false, false);
      const definition = parseTransform(saved.workbenches[2].entries[TRANSFORM_STORAGE_KEY]);
      assertEqual(definition.mappings[0].mode, 'repeat', false, false);
      assertEqual(definition.source?.rootElement, 'persons', false, false);
      assertEqual(definition.target?.rootElement, 'employees', false, false);
      assertContains(definition.input, '<persons>');
    });
    view.unmount();
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'XSLT' });
    assertDom(screen.getByLabelText('Generated stylesheet'), 'value', xslt, false);
  });

  it('selects saved XML from workbenches currently displaying JSON', async () => {
    const workspace = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
    workspace.workbenches[0].entries['schema-sculptor-markup-language'] = 'json';
    workspace.workbenches[1].kind = 'json';
    workspace.workbenches[1].entries['schema-sculptor-markup-language'] = 'json';
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(workspace));
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    await selectSources();
    assertDom(screen.getByLabelText('Source datasource'), 'value', 'orders', false);
    assertDom(screen.getByLabelText('Target datasource'), 'value', 'invoices', false);
    selectMapping('order', 'invoice', 'repeat');
    selectMapping('name', 'customer');
    fireEvent.click(screen.getByRole('tab', { name: 'XSLT' }));
    assertContains(screen.getByLabelText<HTMLTextAreaElement>('Generated stylesheet').value, 'customer');
  });

  it('keeps custom preview input and existing named group mappings during paired conversion', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    await selectSources();
    selectMapping('order', 'invoice', 'repeat', 'invoice-output');
    selectMapping('name', 'customer');
    fireEvent.click(screen.getByRole('tab', { name: 'Input / Transform / Result' }));
    fireEvent.change(screen.getByLabelText('Input XML'), { target: { value: '<custom/>' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Mapping' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create source + target collections...' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create collections' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Input / Transform / Result' }));
    assertDom(screen.getByLabelText('Input XML'), 'value', '<custom/>', false);
    await waitFor(() => {
      const saved = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      const definition = parseTransform(saved.workbenches[2].entries[TRANSFORM_STORAGE_KEY]);
      assertLength(definition.mappings, 3, false);
      assertEqual(definition.mappings[1].templateMode, 'invoice-output', false, false);
      assertEqual(definition.mappings[1].mode, 'repeat', false, false);
      assertEqual(definition.input, '<custom/>', false, false);
    });
  });

  it('surfaces preview service errors without displaying stale results', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    await selectSources();
    selectMapping('order', 'invoice', 'repeat');
    selectMapping('name', 'customer');
    fireEvent.click(screen.getByRole('tab', { name: 'Input / Transform / Result' }));
    global.fetch = mockFunction(async () => ({
      ok: false, status: 408, text: async () => '{"detail":"Transform preview exceeded its five-second execution limit."}',
    } as Response));
    fireEvent.click(screen.getByRole('button', { name: 'Run Transform' }));
    assertDom(await screen.findByRole('alert'), 'text-content', 'five-second', false);
    assertDom(screen.getByLabelText('Result XML'), 'value', '', false);
    assertDom(screen.getByRole('button', { name: 'Run Transform' }), 'disabled', undefined, true);
  });

  it('creates a separate Transform from File > New without showing schema tabs', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    fireEvent.pointerDown(screen.getByRole('menuitem', { name: 'File' }), { button: 0 });
    fireEvent.keyDown(await screen.findByRole('menuitem', { name: 'New' }), { key: 'ArrowRight' });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Transform Workbench' }));
    const workbenchTabs = screen.getByRole('tablist', { name: 'Workbenches' });
    assertLength(within(workbenchTabs).getAllByRole('tab'), 4, false);
    assertDom(screen.getByRole('tab', { name: /TRANSFORM Transform 1/ }), 'attribute', ['aria-selected', 'true'], false);
    assertDom(screen.queryByRole('button', { name: 'Schema Form' }), 'in-document', undefined, true);
    assertDom(screen.getByRole('tab', { name: 'Mapping' }), 'attribute', ['aria-selected', 'true'], false);
  });

  it('flags source changes and retains mappings for explicit repair when a snapshot is refreshed', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: 'Mapping' });
    await selectSources();
    selectMapping('order', 'invoice', 'repeat');
    selectMapping('name', 'customer');
    fireEvent.click(screen.getByRole('tab', { name: /XML Orders/ }));
    fireEvent.change(within(screen.getByRole('tabpanel')).getByPlaceholderText('Paste your XML here...'), {
      target: { value: '<orders><order id="7"><renamed>Alice</renamed></order></orders>' },
    });
    fireEvent.click(screen.getByRole('tab', { name: /TRANSFORM Order mapping/ }));
    assertDom(await screen.findByText(/This workspace file has changed/), 'in-document', undefined, false);
    fireEvent.click(screen.getAllByRole('button', { name: 'Refresh snapshot' })[0]);
    assertDom(await screen.findByText('Missing field - repair this mapping'), 'in-document', undefined, false);
    assertLength(screen.getAllByRole('button', { name: /Remove mapping/ }), 2, false);
    fireEvent.click(screen.getByRole('tab', { name: 'XSLT' }));
    assertDom(screen.getByRole('alert'), 'text-content', 'source field no longer exists', false);
    assertDom(screen.getByRole('button', { name: 'Export XSLT...' }), 'disabled', undefined, false);
  });
});
