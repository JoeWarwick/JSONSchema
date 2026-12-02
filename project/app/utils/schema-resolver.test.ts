import { describe, test } from 'node:test';
import { assertBoolean, assertEqual, assertThrows } from '~/test/node-test-helpers';
import { resolveSchema, rehydrateSchema } from "~/utils/schema-resolver";

describe('schema-resolver fallback behavior', () => {
  test('resolveSchema hoists and inlines $defs into properties', async () => {
    const unresolved = {
      $id: 'https://example.com/ecommerce.schema.json',
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $defs: {
        product: {
          $anchor: 'ProductSchema',
          type: 'object',
          properties: {
            name: { type: 'string' },
            price: { type: 'number', minimum: 0 }
          }
        },
        order: {
          $anchor: 'OrderSchema',
          type: 'object',
          properties: {
            orderId: { type: 'string' },
            items: { type: 'array', items: { $ref: '#ProductSchema' } }
          }
        }
      }
    } as any;

    const resolved = await resolveSchema(unresolved as any) as any;
    // debug output for CI/local runs
    // (removed temporary debug log)

    // Expect a root object with properties containing `order`
    assertBoolean(resolved, true, false);
    assertEqual(resolved.type, 'object', false, false);
    assertBoolean(resolved.properties, true, false);
    assertEqual(Object.prototype.hasOwnProperty.call(resolved.properties, 'order'), true, false, false);

    const order = resolved.properties.order;
    assertBoolean(order, true, false);
    assertEqual(order.type, 'object', false, false);
    assertBoolean(order.properties, true, false);
    assertEqual(Object.prototype.hasOwnProperty.call(order.properties, 'orderId'), true, false, false);
    assertEqual(order.properties.orderId.type, 'string', false, false);

    // items should be an array whose items are inlined product object
    assertEqual(order.properties.items.type, 'array', false, false);
    assertBoolean(order.properties.items.items, true, false);
    assertEqual(order.properties.items.items.type, 'object', false, false);
    assertEqual(order.properties.items.items.properties.name.type, 'string', false, false);
    assertEqual(order.properties.items.items.properties.price.type, 'number', false, false);
  });

  test('resolveSchema handles deeply nested object schemas without overflowing the stack', async () => {
    const makeDeepSchema = (depth: number) => {
      const leaf = { type: 'string', title: 'leaf' };
      let current: any = leaf;

      for (let index = 0; index < depth; index++) {
        current = {
          type: 'object',
          title: `level-${depth - index}`,
          properties: {
            child: current,
          },
        };
      }

      return current;
    };

    const resolved = await resolveSchema(makeDeepSchema(60) as any) as any;

    assertBoolean(resolved, true, false);

    let cursor = resolved;
    for (let index = 0; index < 60; index++) {
      assertEqual(cursor.type, 'object', false, false);
      cursor = cursor.properties.child;
    }

    assertEqual(cursor.type, 'string', false, false);
    assertEqual(cursor.title, 'leaf', false, false);
  });

  test('rehydrateSchema handles deeply nested plain objects without overflowing the stack', () => {
    const makeDeepObject = (depth: number) => {
      const root: any = {};
      let cursor = root;
      for (let i = 0; i < depth; i++) {
        cursor.level = i;
        cursor.child = {};
        cursor = cursor.child;
      }
      cursor.leaf = true;
      return root;
    };

    const original = makeDeepObject(150);
    const edited = makeDeepObject(150);
    edited.child.child.child.marker = 'updated';

    assertThrows(() => rehydrateSchema(original as any, edited as any), undefined, true);
  });
});
