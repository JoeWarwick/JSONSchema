import { beforeEach, describe, it } from 'node:test';
import { assertCalledTimes, assertEqual, assertThrows, each, mockFunction } from '~/test/node-test-helpers';
import {
  contentFingerprint, createWorkbench, createWorkbenchStorage, exportWorkbench, importWorkbench,
  migrateLegacyWorkspace, parseWorkspace,
} from './workspace';
import { parseTransform, TRANSFORM_STORAGE_KEY } from '../utils/transform';

describe('workspace persistence', () => {
  beforeEach(() => localStorage.clear());

  it('isolates documents with identical schema and variant keys', () => {
    const left = createWorkbench('json', 'left', 'Left');
    const right = createWorkbench('json', 'right', 'Right');
    const changed = mockFunction();
    const leftStorage = createWorkbenchStorage(left.entries, changed);
    const rightStorage = createWorkbenchStorage(right.entries, changed);
    leftStorage.setItem('schema-sculptor-schema', '{"type":"string"}');
    rightStorage.setItem('schema-sculptor-schema', '{"type":"number"}');
    leftStorage.setItem('json-instance-variants:shared', 'left');
    rightStorage.setItem('json-instance-variants:shared', 'right');
    leftStorage.removeItem('json-instance-variants:shared');
    assertEqual(rightStorage.getItem('json-instance-variants:shared'), 'right', false, false);
    assertEqual(leftStorage.getItem('schema-sculptor-schema'), '{"type":"string"}', false, false);
    assertEqual(localStorage.length, 0, false, false);
    const calls = changed.mock.calls.length;
    leftStorage.setItem('schema-sculptor-schema', '{"type":"string"}');
    assertCalledTimes(changed, calls, false);
  });

  it('migrates language-specific content, ERD and view state without deleting legacy storage', () => {
    localStorage.setItem('schema-sculptor-markup-language', 'xml');
    localStorage.setItem('schema-sculptor-schema-xml', '{"xs:schema":{}}');
    localStorage.setItem('schema-sculptor-instance-json', '{"legacy":true}');
    localStorage.setItem('schema-sculptor-erd', '{"tables":[]}');
    localStorage.setItem('xml-schema-layout:example:', '["root"]');
    localStorage.setItem('schema-sculptor-locale', 'fr');
    const value = migrateLegacyWorkspace(localStorage);
    assertEqual(value.workbenches[0].kind, 'xml', false, false);
    assertEqual(value.workbenches[0].entries['schema-sculptor-instance-json'], '{"legacy":true}', false, false);
    assertEqual(value.workbenches[0].entries['schema-sculptor-erd'], '{"tables":[]}', false, false);
    assertEqual(value.workbenches[0].entries['xml-schema-layout:example:'], '["root"]', false, false);
    assertEqual(value.workbenches[0].entries['schema-sculptor-locale'], undefined, false, false);
    assertEqual(localStorage.getItem('schema-sculptor-schema-xml'), '{"xs:schema":{}}', false, false);
    assertEqual(parseWorkspace(JSON.stringify(value)), value, true, false);
  });

  it('round-trips an editable workbench and assigns a fresh ID on import', () => {
    const bench = createWorkbench('xml', 'original', 'Orders');
    bench.entries['schema-sculptor-instance-xml'] = '<orders/>';
    const reopened = importWorkbench(exportWorkbench(bench), 'new');
    assertEqual(reopened.id, 'new', false, false);
    assertEqual(reopened.entries, bench.entries, true, false);
    assertEqual(reopened.savedContent, contentFingerprint(reopened), false, false);
  });

  it('does not mark view navigation as a content modification', () => {
    const bench = createWorkbench('json', 'one', 'One');
    bench.entries['schema-sculptor-active-tab'] = 'schema';
    bench.entries['schema-sculptor-graph-collapse-state'] = '{}';
    assertEqual(contentFingerprint(bench), bench.savedContent, false, false);
    bench.entries['schema-sculptor-instance-json'] = '{"changed":true}';
    assertEqual(contentFingerprint(bench), bench.savedContent, false, true);
  });

  it('marks renamed workbenches as modified', () => {
    const bench = createWorkbench('json', 'one', 'Original');
    bench.name = 'Renamed';
    assertEqual(contentFingerprint(bench), bench.savedContent, false, true);
    bench.name = 'Original';
    assertEqual(contentFingerprint(bench), bench.savedContent, false, false);
  });

  it('does not mark canonical schema key ordering as a user edit', () => {
    const bench = createWorkbench('json', 'one', 'One');
    bench.entries['schema-sculptor-schema'] = '{"type":"object","additionalProperties":true}';
    assertEqual(contentFingerprint(bench), bench.savedContent, false, false);
  });

  each(it, [
    '{',
    '{"version":2,"workbenches":[],"activeId":null}',
    '{"version":1,"workbenches":[],"activeId":"missing"}',
    JSON.stringify({ version: 1, activeId: 'bad', workbenches: [{
      ...createWorkbench('json', 'bad', 'Bad'), entries: { 'schema-sculptor-schema': '{invalid' },
    }] }),
    JSON.stringify({ version: 1, activeId: 'same', workbenches: [
      createWorkbench('json', 'same', 'One'), createWorkbench('xml', 'same', 'Two'),
    ] }),
  ])('rejects invalid workspace data instead of overwriting it: %s', text => {
    assertThrows(() => parseWorkspace(text), undefined, false);
  });

  it('supports closing every workbench without resurrecting a legacy session', () => {
    assertEqual(parseWorkspace('{"version":1,"activeId":null,"workbenches":[]}').workbenches, [], true, false);
  });

  it('exports, imports and tracks Transform definitions independently of the selected view', () => {
    const bench = createWorkbench('transform', 'mapping', 'Mapping');
    const reopened = importWorkbench(exportWorkbench(bench), 'reopened');
    const definition = parseTransform(reopened.entries[TRANSFORM_STORAGE_KEY]);
    definition.input = '<input/>';
    reopened.entries[TRANSFORM_STORAGE_KEY] = JSON.stringify(definition);
    assertEqual(contentFingerprint(reopened), reopened.savedContent, false, true);
    assertEqual(reopened.entries['schema-sculptor-schema'], undefined, false, false);
  });
});
