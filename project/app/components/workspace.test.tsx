import { beforeEach, describe, it } from 'node:test';
import { assertBoolean, assertContains, assertDom, assertEqual, assertLength, each, mockFunction, mockMethod } from '~/test/node-test-helpers';
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import WorkspaceRoute from '../routes/workbench';
import { contentFingerprint, createWorkbench, parseWorkspace, WORKSPACE_STORAGE_KEY } from '../state/workspace';

async function openFileMenu() {
  fireEvent.pointerDown(screen.getByRole('menuitem', { name: /^File$/ }), { button: 0 });
}

async function newWorkbench(label: string) {
  await openFileMenu();
  const newItem = await screen.findByRole('menuitem', { name: /^New$/ });
  fireEvent.keyDown(newItem, { key: 'ArrowRight' });
  fireEvent.click(await screen.findByRole('menuitem', { name: label }));
}

describe('workspace integration', () => {
  beforeEach(() => localStorage.clear());

  it('creates typed workbenches, preserves input/view state and restores the active tab after remount', async () => {
    const view = render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: /JSON 1/ });
    const firstInput = await screen.findByPlaceholderText(/Paste your JSON here/);
    fireEvent.change(firstInput, { target: { value: '{"first":1}' } });
    fireEvent.click(screen.getByRole('button', { name: /^Schema Input$/ }));

    await newWorkbench('YAML Workbench');
    await screen.findByRole('tab', { name: /YAML 1/ });
    const yamlInput = await screen.findByPlaceholderText(/Paste your YAML here/);
    fireEvent.change(yamlInput, { target: { value: 'second: 2' } });

    fireEvent.click(screen.getByRole('tab', { name: /JSON 1/ }));
    assertDom(screen.getByText('Schema Input', { selector: 'h2' }), 'in-document', undefined, false);
    fireEvent.click(screen.getByRole('button', { name: /^JSON Input$/ }));
    assertDom(screen.getByPlaceholderText(/Paste your JSON here/), 'value', '{"first":1}', false);
    fireEvent.click(screen.getByRole('tab', { name: /YAML 1/ }));
    assertDom(screen.getByPlaceholderText(/Paste your YAML here/), 'value', 'second: 2', false);

    await waitFor(() => {
      const saved = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      assertLength(saved.workbenches, 2, false);
      assertEqual(saved.workbenches[1].entries['schema-sculptor-instance-yaml'], 'second: 2', false, false);
      assertEqual(saved.activeId, saved.workbenches[1].id, false, false);
    });
    view.unmount();
    render(<WorkspaceRoute />);
    assertDom(await screen.findByRole('tab', { name: /YAML 1/ }), 'attribute', ['aria-selected', 'true'], false);
    await waitFor(() => assertDom(screen.getByPlaceholderText(/Paste your YAML here/), 'value', 'second: 2', false));
  });

  it('protects modified workbenches and supports keyboard tab navigation and closing the last tab', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: /JSON 1/ });
    fireEvent.change(await screen.findByPlaceholderText(/Paste your JSON here/), { target: { value: '{"keep":true}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close JSON 1' }));
    assertDom(await screen.findByRole('dialog'), 'in-document', undefined, false);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    assertDom(screen.getByPlaceholderText(/Paste your JSON here/), 'value', '{"keep":true}', false);

    await newWorkbench('Entity Workbench');
    assertDom(await screen.findByRole('tab', { name: /Entity 1/ }), 'attribute', ['aria-selected', 'true'], false);
    assertDom(screen.getByRole('button', { name: /^Entity Graph$/ }), 'in-document', undefined, false);
    assertDom(screen.queryByRole('button', { name: /^(JSON Input|Instance Form|Schema Input|Schema Form|Schema Graph)$/ }), 'in-document', undefined, true);
    assertDom(screen.queryByRole('radio'), 'in-document', undefined, true);
    assertDom(screen.queryByRole('menuitem', { name: /^Schema$/ }), 'in-document', undefined, true);
    assertDom(screen.getByRole('menuitem', { name: /^ERD$/ }), 'in-document', undefined, false);
    fireEvent.keyDown(screen.getByRole('tab', { name: /Entity 1/ }), { key: 'ArrowLeft' });
    assertDom(screen.getByRole('tab', { name: /JSON 1/ }), 'focus', undefined, false);
    fireEvent.click(screen.getByRole('button', { name: 'Close Entity 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close JSON 1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    assertLength(screen.queryAllByRole('tab'), 0, false);
    assertLength(parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!).workbenches, 0, false);
  });

  it('migrates legacy content without overwriting the old storage keys', async () => {
    localStorage.setItem('schema-sculptor-instance-json', '{"legacy":true}');
    render(<WorkspaceRoute />);
    await waitFor(() => assertDom(screen.getByPlaceholderText(/Paste your JSON here/), 'value', '{"legacy":true}', false));
    fireEvent.change(screen.getByPlaceholderText(/Paste your JSON here/), { target: { value: '{"new":true}' } });
    await waitFor(() => {
      const saved = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      assertEqual(saved.workbenches[0].entries['schema-sculptor-instance-json'], '{"new":true}', false, false);
    });
    assertEqual(localStorage.getItem('schema-sculptor-instance-json'), '{"legacy":true}', false, false);
  });

  it('restores invalid in-progress input instead of discarding it', async () => {
    const bench = createWorkbench('json', 'invalid', 'Draft');
    bench.entries['schema-sculptor-instance-json'] = '{"unfinished":';
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ version: 1, activeId: bench.id, workbenches: [bench] }));
    render(<WorkspaceRoute />);
    await waitFor(() => assertDom(screen.getByPlaceholderText(/Paste your JSON here/), 'value', '{"unfinished":', false));
    await waitFor(() => {
      assertEqual(parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!).workbenches[0].entries['schema-sculptor-instance-json'], '{"unfinished":', false, false);
    });
  });

  it('exports and reopens an editable workbench without replacing the current document', async () => {
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    const click = mockMethod(HTMLAnchorElement.prototype, 'click').mock.mockImplementation(() => {});
    let blob: Blob | undefined;
    URL.createObjectURL = mockFunction((value: Blob | MediaSource) => {
      if (value instanceof Blob) blob = value;
      return 'blob:workbench';
    });
    URL.revokeObjectURL = mockFunction();
    try {
      render(<WorkspaceRoute />);
      fireEvent.change(await screen.findByPlaceholderText(/Paste your JSON here/), { target: { value: '{"saved":42}' } });
      await openFileMenu();
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Save Workbench...' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Download Copy' }));
      await waitFor(() => assertBoolean(blob !== undefined, true, false));
      assertDom(screen.getByRole('status'), 'text-content', 'Download requested, not confirmed', false);
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      const text = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsText(blob!);
      });
      const file = new File([text], 'saved.workbench.json', { type: 'application/json' });
      Object.defineProperty(file, 'text', { value: async () => text });
      fireEvent.change(screen.getByLabelText('Open...'), { target: { files: [file] } });
      await waitFor(() => assertLength(screen.getAllByRole('tab'), 2, false));
      await waitFor(() => assertDom(within(screen.getByRole('tabpanel')).getByPlaceholderText(/Paste your JSON here/), 'value', '{"saved":42}', false));
      await waitFor(() => {
        const saved = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
        assertEqual(saved.workbenches[0].savedContent, contentFingerprint(saved.workbenches[0]), false, true);
      });
    } finally {
      click.mock.restore();
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  });

  it('leaves corrupt persisted workspaces untouched and shows an explicit error', async () => {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, '{corrupt');
    render(<WorkspaceRoute />);
    assertDom(await screen.findByRole('alert'), 'text-content', 'Unable to restore', false);
    assertEqual(localStorage.getItem(WORKSPACE_STORAGE_KEY), '{corrupt', false, false);
  });

  it('opens JSON schemas and XML instances into new workbenches and keeps their state isolated', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: /JSON 1/ });
    const schemaText = '{"type":"object","properties":{"name":{"type":"string"}}}';
    const schema = new File([schemaText], 'person.json');
    Object.defineProperty(schema, 'text', { value: async () => schemaText });
    fireEvent.change(screen.getByLabelText('Open...'), { target: { files: [schema] } });
    const schemaDialog = await screen.findByRole('dialog');
    fireEvent.click(within(schemaDialog).getByRole('button', { name: /^Schema$/ }));
    await waitFor(() => assertLength(screen.getAllByRole('tab'), 2, false));
    await waitFor(() => {
      assertDom(within(screen.getByRole('tabpanel')).getByText('Schema Input', { selector: 'h2' }), 'in-document', undefined, false);
    });

    const xml = new File(['<orders><id>7</id></orders>'], 'orders.xml');
    Object.defineProperty(xml, 'text', { value: async () => '<orders><id>7</id></orders>' });
    fireEvent.change(screen.getByLabelText('Open...'), { target: { files: [xml] } });
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Instance data' }));
    await waitFor(() => assertLength(screen.getAllByRole('tab'), 3, false));
    await waitFor(() => {
      const saved = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      const xmlBench = saved.workbenches[2];
      assertContains(xmlBench.entries['schema-sculptor-instance-xml'], '<orders>');
      assertContains(xmlBench.entries['schema-sculptor-schema-xml'], 'xs:schema');
      assertEqual(xmlBench.entries['schema-sculptor-schema'], undefined, false, false);
      assertContains(saved.workbenches[1].entries['schema-sculptor-schema'], '"name"');
      assertEqual(contentFingerprint(saved.workbenches[1]), saved.workbenches[1].savedContent, false, false);
      assertEqual(contentFingerprint(xmlBench), xmlBench.savedContent, false, false);
    });
    assertDom(screen.getByRole('radio', { name: 'XML' }), 'attribute', ['aria-checked', 'true'], false);
  });

  it('renames a workbench and protects the changed name on close', async () => {
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: /JSON 1/ });
    await openFileMenu();
    fireEvent.click(await screen.findByRole('menuitem', { name: /Rename Workbench/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Customers' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    assertDom(await screen.findByRole('tab', { name: /Customers/ }), 'in-document', undefined, false);
    fireEvent.click(screen.getByRole('button', { name: 'Close Customers' }));
    assertDom(await screen.findByRole('dialog'), 'text-content', 'Customers', false);
  });

  each(it, ['json', 'yaml', 'xml'] as const)('hides Entity Graph and ignores a stale ERD view in a %s workbench', async kind => {
    const bench = createWorkbench(kind, 'document', 'Document');
    bench.entries['schema-sculptor-active-tab'] = 'erd';
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ version: 1, activeId: bench.id, workbenches: [bench] }));
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: /Document/ });
    assertDom(screen.queryByRole('button', { name: 'Entity Graph' }), 'in-document', undefined, true);
    assertDom(screen.queryByRole('menuitem', { name: 'ERD' }), 'in-document', undefined, true);
    assertDom(screen.getByRole('button', { name: 'Schema Graph' }), 'in-document', undefined, false);
    await waitFor(() => {
      const saved = parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!);
      assertEqual(saved.workbenches[0].entries['schema-sculptor-active-tab'], 'json', false, false);
    });
    assertDom(screen.getByRole('heading', { name: `${kind.toUpperCase()} Input` }), 'in-document', undefined, false);
  });

  it('restores an Entity workbench to its sole graph view even when an old schema view was saved', async () => {
    const bench = createWorkbench('erd', 'entity', 'Entities');
    bench.entries['schema-sculptor-active-tab'] = 'schema';
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ version: 1, activeId: bench.id, workbenches: [bench] }));
    render(<WorkspaceRoute />);
    await screen.findByRole('tab', { name: /Entities/ });
    assertDom(screen.getByRole('button', { name: 'Entity Graph' }), 'in-document', undefined, false);
    assertDom(screen.queryByRole('button', { name: 'Schema Form' }), 'in-document', undefined, true);
    assertDom(await screen.findByRole('button', { name: 'Add Entity' }), 'in-document', undefined, false);
    await waitFor(() => {
      assertEqual(parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!).workbenches[0].entries['schema-sculptor-active-tab'], 'erd', false, false);
    });
  });
});
