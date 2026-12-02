import { describe, test } from 'node:test';
import { assertEqual } from '~/test/node-test-helpers';
import { generateSchema } from './schema-generator';

describe('generateSchema', () => {
  test('truncates deeply nested objects at the recursion limit', () => {
    const makeDeepObject = (depth: number) => {
      const root: any = {};
      let cursor = root;

      for (let index = 0; index < depth; index++) {
        cursor.child = {};
        cursor = cursor.child;
      }

      cursor.leaf = true;
      return root;
    };

    const schema = generateSchema(makeDeepObject(40));

    let current: any = schema;
    for (let index = 0; index < 29; index++) {
      current = current.properties.child;
    }

    assertEqual(current.properties.child.description, 'Maximum recursion depth reached', false, false);
  });

  test('handles circular references without overflowing the stack', () => {
    const circular: any = {};
    circular.self = circular;

    const schema = generateSchema(circular);

    assertEqual(schema.type, 'object', false, false);
    assertEqual((schema.properties as any).self.description, 'Circular reference detected', false, false);
  });
});