import { before as beforeAll, describe, it } from 'node:test';
import { assertCalled, assertCalledTimes, assertCalledWith, assertContains, assertEqual, assertRejects, assertThrows, each, mockFunction, objectContaining } from '~/test/node-test-helpers';
import { createHash } from 'node:crypto';
import { TextEncoder } from 'node:util';
import { createWorkbench, importWorkbench } from '../state/workspace';
import {
  chooseLocalFile, loadLocalLocations, localWorkbenchProvider, LocalSaveConflictError,
  snapshotWorkbench, storeLocalLocation, suggestedWorkbenchFilename, supportsLocalSave, workbenchFilename,
  type LocalFileHandle,
} from './workbench-storage';

function fakeHandle(initial = '') {
  let text = initial;
  const writable = {
    write: mockFunction(async (value: string) => { text = value; }),
    close: mockFunction(async () => {}),
    abort: mockFunction(async () => {}),
  };
  const handle: LocalFileHandle = {
    kind: 'file', name: 'Test.workbench.json',
    getFile: mockFunction(async () => ({ text: async () => text } as File)),
    createWritable: mockFunction(async () => writable),
    queryPermission: mockFunction<NonNullable<LocalFileHandle['queryPermission']>>(
      async () => 'granted' as PermissionState,
    ),
    requestPermission: mockFunction<NonNullable<LocalFileHandle['requestPermission']>>(
      async () => 'granted' as PermissionState,
    ),
  };
  return { handle, writable, externalEdit: (value: string) => { text = value; } };
}

describe('workbench local storage', () => {
  beforeAll(() => {
    Object.defineProperty(global, 'TextEncoder', { configurable: true, value: TextEncoder });
    Object.defineProperty(crypto, 'subtle', {
      configurable: true, value: {
        digest: async (_algorithm: string, value: Uint8Array) =>
          new Uint8Array(createHash('sha256').update(value).digest()).buffer,
      },
    });
  });

  each(it, ['json', 'yaml', 'xml', 'erd', 'transform', 'openapi'] as const)(
    'captures an immutable portable %s workbench snapshot', kind => {
      const bench = createWorkbench(kind, 'original', 'Original');
      const snapshot = snapshotWorkbench(bench);
      bench.name = 'Later edits';
      bench.entries.later = 'not in snapshot';
      const reopened = importWorkbench(snapshot.text, 'reopened');
      assertEqual(reopened.name, 'Original', false, false);
      assertEqual(reopened.entries.later, undefined, false, false);
      assertEqual(reopened.savedContent, snapshot.fingerprint, false, false);
      assertContains(snapshot.text, '"handle"', true);
    },
  );

  it('normalizes suggestions, appends the extension once and validates unsafe names', () => {
    assertEqual(suggestedWorkbenchFilename('Orders / Draft'), 'Orders _ Draft.workbench.json', false, false);
    assertEqual(suggestedWorkbenchFilename('CON'), '_CON.workbench.json', false, false);
    assertEqual(workbenchFilename('Orders'), 'Orders.workbench.json', false, false);
    assertEqual(workbenchFilename('Orders.WORKBENCH.JSON'), 'Orders.WORKBENCH.JSON', false, false);
    for (const name of ['', ' ', 'file.', 'file ', 'a/b', 'a\\b', 'CON.json', 'nul', 'bad\u0000', 'a'.repeat(256)]) {
      assertThrows(() => workbenchFilename(name), undefined, false);
    }
  });

  it('writes and closes before returning a destination revision', async () => {
    const { handle, writable } = fakeHandle();
    const snapshot = snapshotWorkbench(createWorkbench('json', 'one', 'One'));
    const location = await localWorkbenchProvider.write(snapshot, { provider: 'local', handle, revision: '' });
    assertCalledWith(writable.write, [snapshot.text], false);
    assertCalledTimes(writable.close, 1, false);
    assertEqual(location.revision, createHash('sha256').update(snapshot.text).digest('hex'), false, false);
    await localWorkbenchProvider.write(snapshot, location);
    assertCalledTimes(writable.write, 2, false);
  });

  it('detects external modifications and never overwrites the changed file', async () => {
    const { handle, writable, externalEdit } = fakeHandle();
    const snapshot = snapshotWorkbench(createWorkbench('json', 'one', 'One'));
    const location = await localWorkbenchProvider.write(snapshot, { provider: 'local', handle, revision: '' });
    externalEdit('other application changes');
    await assertRejects(localWorkbenchProvider.write(snapshot, location), LocalSaveConflictError);
    assertCalledTimes(writable.write, 1, false);
  });

  it('requests renewed write permission and does not write when denied', async () => {
    const { handle, writable } = fakeHandle();
    handle.queryPermission = mockFunction<NonNullable<LocalFileHandle['queryPermission']>>(
      async () => 'prompt' as PermissionState,
    );
    const requestPermission = mockFunction<NonNullable<LocalFileHandle['requestPermission']>>(
      async () => 'denied' as PermissionState,
    );
    handle.requestPermission = requestPermission;
    const snapshot = snapshotWorkbench(createWorkbench('json', 'one', 'One'));
    await assertRejects(localWorkbenchProvider.write(snapshot, { provider: 'local', handle, revision: '' }), 'denied');
    assertCalledWith(requestPermission, [{ mode: 'readwrite' }], false);
    assertCalled(writable.write, true);
  });

  it('aborts failed writes and propagates disk errors instead of reporting success', async () => {
    const { handle, writable } = fakeHandle();
    writable.close.mock.mockImplementationOnce(() => Promise.reject(new DOMException('Disk full', 'QuotaExceededError')));
    await assertRejects(localWorkbenchProvider.write(snapshotWorkbench(createWorkbench('xml', 'one', 'One')), {
      provider: 'local', handle, revision: '',
    }), 'Disk full');
    assertCalled(writable.abort, false);
  });

  it('treats only native-picker cancellation as cancellation, not permission or write failures', async () => {
    const picker = mockFunction();
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: picker });
    try {
      assertEqual(supportsLocalSave(), true, false, false);
      const { handle } = fakeHandle();
      picker.mock.mockImplementationOnce(() => Promise.resolve(handle));
      assertEqual(await chooseLocalFile('One'), handle, false, false);
      assertCalledWith(picker, [objectContaining({ suggestedName: 'One.workbench.json' })], false);
      picker.mock.mockImplementationOnce(() => Promise.reject(new DOMException('Cancelled', 'AbortError')));
      assertEqual(await chooseLocalFile('One'), null, false, false);
      picker.mock.mockImplementationOnce(() => Promise.reject(new DOMException('Not allowed', 'SecurityError')));
      await assertRejects(chooseLocalFile('One'), 'Not allowed');
    } finally {
      Reflect.deleteProperty(window, 'showSaveFilePicker');
      Reflect.deleteProperty(window, 'isSecureContext');
    }
  });

  it('reports unavailable IndexedDB storage rather than silently dropping locations', async () => {
    await assertRejects(loadLocalLocations(['one']));
    await assertRejects(storeLocalLocation('one', null));
    assertEqual(await loadLocalLocations([]), new Map(), true, false);
  });
});
