import { describe, test } from 'node:test';
import { assertBoolean, assertEqual } from '~/test/node-test-helpers';
import { getEditorSchema } from "~/state/schemaReducer";

describe('schemaReducer produceResolvedCache normalization', () => {
  test('hoists $defs from source into normalized editor view without $ref/$defs', () => {
    const source = {
      $defs: {
        order: { type: 'object', properties: { orderId: { type: 'string' } } },
        product: { type: 'object', properties: { name: { type: 'string' } } }
      }
    } as any;

    const state: any = {
      source,
      resolvedCache: null,
      derefInProgress: false,
      sourceIsObject: false,
    };

    const editor = getEditorSchema(state) as any;
    assertBoolean(editor, true, false);
    assertBoolean(editor.properties, true, false);
    assertBoolean(editor.properties.order, true, false);
    // editors should not receive $ref placeholders
    assertEqual(editor.properties.order.$ref, undefined, false, false);
    // editors should not see top-level $defs
    assertEqual(editor.$defs, undefined, false, false);
  });

  test('inlines $ref entries from resolvedCache into editor view', () => {
    const resolved = {
      $defs: {
        order: { type: 'object', properties: { orderId: { type: 'string' } } }
      },
      properties: {
        order: { $ref: '#/$defs/order' }
      }
    } as any;

    const state: any = {
      source: null,
      resolvedCache: resolved,
      derefInProgress: false,
      sourceIsObject: false,
    };

    const editor = getEditorSchema(state) as any;
    assertBoolean(editor, true, false);
    assertBoolean(editor.properties, true, false);
    // $ref should have been inlined into concrete schema
    assertEqual(editor.properties.order.$ref, undefined, false, false);
    assertEqual(editor.properties.order.type, 'object', false, false);
    // no top-level $defs on editor view
    assertEqual(editor.$defs, undefined, false, false);
  });

  test('preserves source property facets when resolved property omits them', () => {
    const source = {
      type: 'object',
      properties: {
        jobs: {
          type: 'object',
          patternProperties: {
            '^[_a-zA-Z][a-zA-Z0-9_-]*$': {
              type: 'object'
            }
          },
          minProperties: 1,
          maxProperties: 1,
          additionalProperties: false,
        }
      }
    } as any;

    const resolved = {
      type: 'object',
      properties: {
        jobs: {
          type: 'object',
          patternProperties: {
            '^[_a-zA-Z][a-zA-Z0-9_-]*$': {
              type: 'object'
            }
          },
          minProperties: 1,
          additionalProperties: false,
        }
      }
    } as any;

    const state: any = {
      source,
      resolvedCache: resolved,
      derefInProgress: false,
      sourceIsObject: true,
    };

    const editor = getEditorSchema(state) as any;
    assertEqual(editor?.properties?.jobs?.minProperties, 1, false, false);
    assertEqual(editor?.properties?.jobs?.maxProperties, 1, false, false);
  });
});
