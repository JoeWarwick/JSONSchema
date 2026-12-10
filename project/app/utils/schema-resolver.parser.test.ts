import { describe, test } from 'node:test';
import { assertBoolean, assertEqual } from '~/test/node-test-helpers';
import { resolveSchema } from "~/utils/schema-resolver";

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

describe('json-schema-ref-parser availability', () => {
  test('module can be dynamically imported', async () => {
    const parser = await import('json-schema-ref-parser');
    assertBoolean(parser, true, false);
    // dereference should be available on default export or module itself
    const deref = (parser as any).default?.dereference || (parser as any).dereference;
    assertEqual(typeof deref, 'function', false, false);
  });

  test('resolveSchema uses parser when available and returns object-root schema', async () => {
    const resolved = await resolveSchema(unresolved as any);
    assertBoolean(resolved, true, false);
    // Should not expose top-level $defs after deref
    assertEqual((resolved as any).$defs, undefined, false, false);
    // Should have object root with properties that include `order`
    assertEqual((resolved as any).type, 'object', false, false);
    assertBoolean((resolved as any).properties, true, false);
    assertEqual(Object.prototype.hasOwnProperty.call((resolved as any).properties, 'order'), true, false, false);
  });
});
