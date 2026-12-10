import { describe, test } from 'node:test';
import { assertBoolean, assertEqual } from '~/test/node-test-helpers';
import { getEditorSchema } from "~/state/schemaReducer";

describe('schemaReducer edge cases', () => {
  test('removes $anchor from editor properties', () => {
    const resolved = {
      type: 'object',
      properties: {
        product: {
          $anchor: 'ProductSchema',
          type: 'object',
          properties: { name: { type: 'string' } }
        }
      }
    } as any;

    const state: any = { source: null, resolvedCache: resolved, derefInProgress: false, sourceIsObject: false };
    const editor = getEditorSchema(state) as any;
    assertBoolean(editor, true, false);
    // properties exposing $anchor are removed from the editor view
    assertEqual(editor.properties.product, undefined, false, false);
  });

  test('prunes defs referenced by other defs (no duplicate inline copy)', () => {
    const source = {
      $defs: {
        product: { type: 'object', properties: { name: { type: 'string' } } },
        order: { type: 'object', properties: { item: { $ref: '#/$defs/product' } } }
      }
    } as any;

    const state: any = { source, resolvedCache: null, derefInProgress: false, sourceIsObject: false };
    const editor = getEditorSchema(state) as any;
    assertBoolean(editor, true, false);
    // order should be exposed
    assertBoolean(editor.properties.order, true, false);
    // product should be pruned because it's referenced by order
    assertEqual(editor.properties.product, undefined, false, false);
    // no top-level $defs
    assertEqual(editor.$defs, undefined, false, false);
  });

  test('resolved payload with nested $defs still yields editor without top-level $defs', () => {
    const resolved = {
      $defs: {
        outer: {
          type: 'object',
          properties: { x: { type: 'string' } },
          $defs: { inner: { type: 'string' } }
        }
      },
      properties: { outer: { $ref: '#/$defs/outer' } }
    } as any;

    const state: any = { source: null, resolvedCache: resolved, derefInProgress: false, sourceIsObject: false };
    const editor = getEditorSchema(state) as any;
    assertBoolean(editor, true, false);
    assertBoolean(editor.properties.outer, true, false);
    // editor must not expose top-level $defs
    assertEqual(editor.$defs, undefined, false, false);
  });
});
