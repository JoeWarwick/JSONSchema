import { describe, test } from 'node:test';
import { assertBoolean, assertEqual } from '~/test/node-test-helpers';
import { getEditorSchema } from "~/state/schemaReducer";

describe('produceResolvedCache direct case', () => {
  test('resolved+source with $defs and $ref in properties is inlined to object schema while retaining provenance', () => {
    const resolved = {
      $defs: {
        order: {
          properties: {
            items: {
              items: {
                properties: {
                  name: { type: 'string' },
                  price: { minimum: 0, type: 'number' }
                },
                type: 'object'
              },
              type: 'array'
            },
            orderId: { type: 'string' }
          },
          required: ['orderId'],
          type: 'object'
        },
        product: {
          properties: {
            name: { type: 'string' },
            price: { minimum: 0, type: 'number' }
          },
          type: 'object'
        }
      },
      properties: {
        order: { $ref: '#/$defs/order' }
      }
    } as any;

    const source = JSON.parse(JSON.stringify(resolved));

    const state: any = { source, resolvedCache: resolved, derefInProgress: false, sourceIsObject: true };
    const editor = getEditorSchema(state) as any;
    assertBoolean(editor, true, false);
    assertEqual(editor.type, 'object', false, false);
    assertBoolean(editor.properties, true, false);
    // order should be an inlined object (not just a $ref placeholder)
    // while retaining provenance for rehydration/import tracking.
    assertEqual(editor.properties.order.$ref, '#/$defs/order', false, false);
    assertEqual(editor.properties.order.type, 'object', false, false);
    assertEqual(editor.properties.order.__from, '#/$defs/order', false, false);
    assertBoolean(editor.properties.order.properties, true, false);
    // nested price.minimum preserved
    assertEqual(editor.properties.order.properties.items.items.properties.price.minimum, 0, false, false);
    // top-level $defs must not be present on editor view
    assertEqual(editor.$defs, undefined, false, false);
  });
});
