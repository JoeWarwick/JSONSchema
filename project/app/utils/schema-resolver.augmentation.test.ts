import { describe, test } from 'node:test';
import { assertBoolean, assertEqual } from '~/test/node-test-helpers';
import { augmentSchemaForKnownIssues } from './schema-resolver';

describe('augmentSchemaForKnownIssues', () => {
  test('wraps root-level concurrency field with oneOf to support string|object', () => {
    // Non-hydrated schema: concurrency is only defined as object
    const schema = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        concurrency: {
          type: 'object',
          properties: {
            group: { type: 'string' },
            'cancel-in-progress': { type: 'boolean' }
          },
          required: ['group'],
          additionalProperties: false
        }
      }
    };

    const augmented = augmentSchemaForKnownIssues(schema) as any;

    // Verify concurrency now has oneOf with string as first variant
    assertBoolean(augmented.properties.concurrency.oneOf, true, false);
    assertEqual(Array.isArray(augmented.properties.concurrency.oneOf), true, false, false);
    assertEqual(augmented.properties.concurrency.oneOf.length, 2, false, false);

    // First variant should be string
    assertEqual(augmented.properties.concurrency.oneOf[0], {
      type: 'string',
      title: 'String'
    }, true, false);

    // Second variant should be the original object definition
    assertEqual(augmented.properties.concurrency.oneOf[1], {
      type: 'object',
      properties: {
        group: { type: 'string' },
        'cancel-in-progress': { type: 'boolean' }
      },
      required: ['group'],
      additionalProperties: false
    }, true, false);

    // Other properties should be unchanged
    assertEqual(augmented.properties.name, { type: 'string' }, true, false);
  });

  test('does not augment when oneOf already exists', () => {
    const schema = {
      type: 'object',
      properties: {
        concurrency: {
          oneOf: [
            { type: 'string' },
            { type: 'object' }
          ]
        }
      }
    };

    const augmented = augmentSchemaForKnownIssues(schema) as any;

    // Should remain unchanged
    assertEqual(augmented.properties.concurrency.oneOf, [
      { type: 'string' },
      { type: 'object' }
    ], true, false);
  });

  test('does not augment when concurrency is not an object', () => {
    const schema = {
      type: 'object',
      properties: {
        concurrency: { type: 'string' }
      }
    };

    const augmented = augmentSchemaForKnownIssues(schema) as any;

    // Should remain unchanged
    assertEqual(augmented.properties.concurrency, { type: 'string' }, true, false);
  });

  test('returns null/undefined unchanged', () => {
    assertEqual(augmentSchemaForKnownIssues(null), null, false, false);
    assertEqual(augmentSchemaForKnownIssues(undefined), undefined, false, false);
  });

  test('returns non-object values unchanged', () => {
    assertEqual(augmentSchemaForKnownIssues('string' as any), 'string', false, false);
    assertEqual(augmentSchemaForKnownIssues(123 as any), 123, false, false);
    assertEqual(augmentSchemaForKnownIssues(true as any), true, false, false);
  });

  test('handles schema without properties gracefully', () => {
    const schema = { type: 'string' };
    const augmented = augmentSchemaForKnownIssues(schema) as any;
    assertEqual(augmented, { type: 'string' }, true, false);
  });

  test('handles schema.properties not being object gracefully', () => {
    const schema = {
      type: 'object',
      properties: null
    };

    const augmented = augmentSchemaForKnownIssues(schema) as any;
    assertEqual(augmented.properties, null, false, false);
  });

  test('does not mutate the original schema', () => {
    const schema = {
      type: 'object',
      properties: {
        concurrency: {
          type: 'object',
          properties: { group: { type: 'string' } }
        }
      }
    };

    augmentSchemaForKnownIssues(schema);

    // Original should be unchanged (shallow equality won't work due to copy, but structure should be same)
    assertEqual(schema.properties.concurrency.type, 'object', false, false);
    assertEqual((schema.properties.concurrency as any)['oneOf'], undefined, false, false);
  });
});
