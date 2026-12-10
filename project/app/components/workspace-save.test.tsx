import { beforeEach, describe, it } from 'node:test';
import { mock } from 'node:test';
import { anything, assertCalled, assertCalledTimes, assertCalledWith, assertDom, assertEqual, clearMockCalls, mockFunction, mockMethod } from '~/test/node-test-helpers';
import React, { useContext } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Menubar } from './ui/menubar/menubar';
import { WorkbenchContext } from '../state/workbench-context';
import { contentFingerprint, createWorkbench, parseWorkspace, WORKSPACE_STORAGE_KEY } from '../state/workspace';
import {
  type LocalSaveLocation,
  type WorkbenchSnapshot,
} from '../utils/workbench-storage';

const actualStorage = await import('../utils/workbench-storage');
const supports = mockFunction<typeof actualStorage.supportsLocalSave>();
const choose = mockFunction<typeof actualStorage.chooseLocalFile>();
const write = mockFunction<typeof actualStorage.localWorkbenchProvider.write>();
const load = mockFunction<typeof actualStorage.loadLocalLocations>();
const store = mockFunction<typeof actualStorage.storeLocalLocation>();
const downloadCopy = mockFunction<typeof actualStorage.downloadWorkbenchCopy>();
const localWorkbenchProvider = { ...actualStorage.localWorkbenchProvider, write };
const toast = { success: mockFunction(), error: mockFunction(), info: mockFunction() };

mock.module(new URL('../utils/workbench-storage.ts', import.meta.url).href, {
  namedExports: {
    ...actualStorage,
    supportsLocalSave: supports,
    chooseLocalFile: choose,
    loadLocalLocations: load,
    storeLocalLocation: store,
    downloadWorkbenchCopy: downloadCopy,
    localWorkbenchProvider,
  },
});
mock.module('sonner', { namedExports: { toast } });

const { Workspace } = await import('./workspace');

const location: LocalSaveLocation = {
  provider: 'local', revision: 'old-revision',
  handle: {
    kind: 'file', name: 'One.workbench.json',
    getFile: mockFunction(), createWritable: mockFunction(),
  },
};
let storage: Storage;

function TestEditor({ menu }: { menu: React.ReactNode }) {
  const context = useContext(WorkbenchContext);
  if (!context) throw new Error('Missing workbench context');
  storage = context.storage;
  return <><Menubar>{menu}</Menubar><label>Draft<input onChange={event =>
    context.storage.setItem('schema-sculptor-instance-json', event.target.value)} /></label></>;
}

async function menuItem(name: string) {
  fireEvent.pointerDown(screen.getByRole('menuitem', { name: 'File' }), { button: 0 });
  const item = await screen.findByRole('menuitem', { name });
  await waitFor(() => assertDom(item, 'attribute', ['data-disabled'], true));
  fireEvent.click(item);
}

async function setup() {
  const bench = createWorkbench('json', 'one', 'One');
  localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ version: 1, activeId: 'one', workbenches: [bench] }));
  const view = render(<Workspace renderWorkbench={menu => <TestEditor menu={menu} />} />);
  await screen.findByRole('tab', { name: /One/ });
  await waitFor(() => assertCalled(load, false));
  fireEvent.change(screen.getByLabelText('Draft'), { target: { value: '{"draft":1}' } });
  await waitFor(() => assertEqual(savedBench().savedContent, contentFingerprint(savedBench()), false, true));
  return view;
}

function savedBench() {
  return parseWorkspace(localStorage.getItem(WORKSPACE_STORAGE_KEY)!).workbenches[0];
}

describe('local workbench saving', () => {
  beforeEach(() => {
    clearMockCalls();
    localStorage.clear();
    supports.mock.mockImplementation(() => true);
    load.mock.mockImplementation(() => Promise.resolve(new Map()));
    store.mock.mockImplementation(() => Promise.resolve(undefined));
    choose.mock.mockImplementation(() => Promise.resolve(location.handle));
    write.mock.mockImplementation(() => Promise.resolve(location));
  });

  it('saves a new destination and subsequent Save writes there without another picker', async () => {
    await setup();
    await menuItem('Save Workbench...');
    const dialog = await screen.findByRole('dialog');
    assertDom(within(dialog).getByLabelText('Filename'), 'value', 'One.workbench.json', false);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save File...' }));
    await waitFor(() => assertDom(screen.queryByRole('dialog'), 'in-document', undefined, true));
    assertCalledTimes(choose, 1, false);
    assertCalledWith(store, ['one', location], false);
    await waitFor(() => assertEqual(savedBench().savedContent, contentFingerprint(savedBench()), false, false));
    fireEvent.change(screen.getByLabelText('Draft'), { target: { value: '{"draft":2}' } });
    await menuItem('Save Workbench...');
    await waitFor(() => assertCalledTimes(write, 2, false));
    assertCalledTimes(choose, 1, false);
    await waitFor(() => assertEqual(savedBench().savedContent, contentFingerprint(savedBench()), false, false));
  });

  it('restores the remembered destination and Save As selects a new one', async () => {
    load.mock.mockImplementation(() => Promise.resolve(new Map([['one', location]])));
    await setup();
    await menuItem('Save Workbench...');
    await waitFor(() => assertCalledTimes(write, 1, false));
    assertCalled(choose, true);
    await menuItem('Save Workbench As...');
    fireEvent.change(await screen.findByLabelText('Filename'), { target: { value: 'Another' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save File...' }));
    await waitFor(() => assertCalledWith(choose, ['Another.workbench.json'], false));
  });

  it('does not change the saved baseline or existing destination when the picker is cancelled', async () => {
    load.mock.mockImplementation(() => Promise.resolve(new Map([['one', location]])));
    choose.mock.mockImplementationOnce(() => Promise.resolve(null));
    await setup();
    await menuItem('Save Workbench As...');
    fireEvent.click(await screen.findByRole('button', { name: 'Save File...' }));
    await waitFor(() => assertCalled(choose, false));
    assertCalled(write, true);
    assertDom(screen.getByRole('dialog'), 'in-document', undefined, false);
    assertEqual(savedBench().savedContent, contentFingerprint(savedBench()), false, true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await menuItem('Save Workbench...');
    await waitFor(() => assertCalledWith(write, [anything(), location], false));
  });

  it('shows invalid filenames inline without opening a picker or starting a write', async () => {
    await setup();
    await menuItem('Save Workbench...');
    fireEvent.change(await screen.findByLabelText('Filename'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save File...' }));
    assertDom(await screen.findByRole('alert'), 'text-content', 'Enter a filename', false);
    fireEvent.change(screen.getByLabelText('Filename'), { target: { value: 'folder/file' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save File...' }));
    assertDom(await screen.findByRole('alert'), 'text-content', 'path separators', false);
    assertCalled(choose, true);
    assertCalled(write, true);
  });

  it('preserves edits made during a write and keeps Save and Close open for newer changes', async () => {
    load.mock.mockImplementation(() => Promise.resolve(new Map([['one', location]])));
    let finish: ((value: LocalSaveLocation) => void) | undefined;
    let snapshot: WorkbenchSnapshot | undefined;
    write.mock.mockImplementationOnce(value => {
      snapshot = value;
      return new Promise(resolve => { finish = resolve; });
    });
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Close One' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save and Close' }));
    await waitFor(() => assertCalled(write, false));
    assertDom(screen.getByRole('button', { name: 'Save and Close' }), 'disabled', undefined, false);
    act(() => storage.setItem('schema-sculptor-instance-json', '{"newer":true}'));
    await act(async () => finish?.(location));
    assertDom(screen.getByRole('tab', { name: /One/, hidden: true }), 'in-document', undefined, false);
    await waitFor(() => assertEqual(savedBench().savedContent, snapshot?.fingerprint, false, false));
    assertEqual(savedBench().savedContent, contentFingerprint(savedBench()), false, true);
    assertEqual(JSON.parse(snapshot!.text).workbench.entries['schema-sculptor-instance-json'], '{"draft":1}', false, false);
    assertDom(screen.getByRole('dialog'), 'text-content', 'changes that have not been saved', false);
  });

  it('waits for the file write before closing and prevents duplicate close/save actions', async () => {
    load.mock.mockImplementation(() => Promise.resolve(new Map([['one', location]])));
    let finish: ((value: LocalSaveLocation) => void) | undefined;
    write.mock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Close One' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save and Close' }));
    assertDom(screen.getByRole('tab', { name: /One/, hidden: true }), 'in-document', undefined, false);
    fireEvent.click(screen.getByRole('button', { name: 'Save and Close' }));
    assertCalledTimes(write, 1, false);
    await act(async () => finish?.(location));
    await waitFor(() => assertDom(screen.queryByRole('tab'), 'in-document', undefined, true));
    assertCalledWith(store, ['one', null], false);
  });

  it('keeps dirty content and the dialog open on failed writes', async () => {
    const log = mockMethod(console, 'error').mock.mockImplementation(() => {});
    write.mock.mockImplementationOnce(() => Promise.reject(new Error('Disk full')));
    await setup();
    await menuItem('Save Workbench...');
    fireEvent.click(await screen.findByRole('button', { name: 'Save File...' }));
    assertDom(await screen.findByRole('alert'), 'text-content', 'Disk full', false);
    assertEqual(savedBench().savedContent, contentFingerprint(savedBench()), false, true);
    assertCalled(store, true);
    log.mock.restore();
  });

  it('does not report failed saves when only remembering the successful destination fails', async () => {
    const log = mockMethod(console, 'error').mock.mockImplementation(() => {});
    store.mock.mockImplementationOnce(() => Promise.reject(new Error('IndexedDB quota exceeded')));
    await setup();
    await menuItem('Save Workbench...');
    fireEvent.click(await screen.findByRole('button', { name: 'Save File...' }));
    assertDom(await screen.findByRole('alert'), 'text-content', 'file was saved', false);
    assertDom(screen.queryByRole('dialog'), 'in-document', undefined, true);
    await waitFor(() => assertEqual(savedBench().savedContent, contentFingerprint(savedBench()), false, false));
    log.mock.restore();
  });

  it('keeps downloaded copies distinct from confirmed saves and does not close on download', async () => {
    await setup();
    supports.mock.mockImplementation(() => false);
    fireEvent.click(screen.getByRole('button', { name: 'Close One' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save and Close' }));
    assertDom(await screen.findByText(/cannot write directly/), 'in-document', undefined, false);
    fireEvent.click(screen.getByRole('button', { name: 'Download Copy' }));
    assertCalled(downloadCopy, false);
    assertDom(screen.getByRole('status'), 'text-content', 'Download requested, not confirmed', false);
    assertEqual(savedBench().savedContent, contentFingerprint(savedBench()), false, true);
    assertCalled(write, true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    assertDom(await screen.findByRole('button', { name: 'Discard' }), 'in-document', undefined, false);
  });
});
