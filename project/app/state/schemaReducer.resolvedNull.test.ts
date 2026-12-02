import { describe, test } from 'node:test';
import { assertBoolean, assertEqual } from '~/test/node-test-helpers';
import { getEditorSchema } from "~/state/schemaReducer";

describe('schemaReducer resolved=null behavior', () => {
  test('when resolved is null and source contains $ref, reducer returns that $ref in editor view', () => {
    const source = {
      order: { $ref: '#/$defs/order' }
    } as any;

    const state: any = {
      source,
      resolvedCache: null,
      derefInProgress: false,
      sourceIsObject: true,
    };

    const editor = getEditorSchema(state) as any;
    assertBoolean(editor, true, false);
    assertBoolean(editor.properties, true, false);
    // Ensure current reducer behavior is captured: editor sees $ref placeholder
    assertEqual(editor.properties.order.$ref, '#/$defs/order', false, false);
    // Editor should not expose top-level $defs
    assertEqual(editor.$defs, undefined, false, false);
  });
});
