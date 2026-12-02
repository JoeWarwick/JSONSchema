import { describe, it } from 'node:test';
import { assertBoolean, assertEqual } from '~/test/node-test-helpers';
import { produceResolvedCache } from './schemaReducer';

describe('produceResolvedCache - Definitions Preservation', () => {
  it('preserves $defs from source when resolving with async resolver', async () => {
    const workflow = {
      $id: 'https://example.com/workflow',
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $defs: {
        job: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            runs: { type: 'string' }
          }
        },
        env: {
          type: 'object',
          properties: {
            key: { type: 'string' }
          }
        }
      },
      type: 'object',
      properties: {
        name: { type: 'string' },
        jobs: { $ref: '#/$defs/job' }
      }
    } as any;

    // Simulate what happens when source is loaded and needs resolution
    const resolved = { ...workflow };
    const sourceIsObject = true;
    const source = workflow;

    const result = produceResolvedCache(resolved, sourceIsObject, source) as any;

    // The key test: result should have $defs preserved
    assertBoolean(result !== undefined, true, false);
    assertBoolean(result.$defs !== undefined, true, false);
    assertBoolean(result.$defs.job !== undefined, true, false);
    assertBoolean(result.$defs.env !== undefined, true, false);
    assertEqual(result.$defs.job.properties.name, { type: 'string' }, true, false);
  });

  it('preserves definitions (legacy key) from source', async () => {
    const legacySchema = {
      $id: 'https://example.com/legacy',
      definitions: {
        person: {
          type: 'object',
          properties: {
            name: { type: 'string' }
          }
        }
      },
      type: 'object',
      properties: {
        user: { $ref: '#/definitions/person' }
      }
    } as any;

    const resolved = { ...legacySchema };
    const sourceIsObject = true;
    const source = legacySchema;

    const result = produceResolvedCache(resolved, sourceIsObject, source) as any;

    assertBoolean(result !== undefined, true, false);
    assertBoolean(result.definitions !== undefined, true, false);
    assertBoolean(result.definitions.person !== undefined, true, false);
    assertEqual(result.definitions.person.properties.name, { type: 'string' }, true, false);
  });

  it('preserves $defs when resolved is null but source has them', async () => {
    const source = {
      $defs: {
        tag: {
          type: 'string',
          enum: ['v1', 'v2']
        }
      },
      type: 'object',
      properties: {
        version: { $ref: '#/$defs/tag' }
      }
    } as any;

    // This simulates when resolver returns null
    const resolved = null;
    const sourceIsObject = true;

    const result = produceResolvedCache(resolved, sourceIsObject, source) as any;

    assertBoolean(result !== undefined, true, false);
    assertBoolean(result.$defs !== undefined, true, false);
    assertBoolean(result.$defs.tag !== undefined, true, false);
  });

  it('adds $defs to resolved when it lacks them but source has them', async () => {
    const source = {
      $defs: {
        address: {
          type: 'object',
          properties: {
            street: { type: 'string' }
          }
        }
      },
      properties: {
        home: { $ref: '#/$defs/address' }
      }
    } as any;

    // Resolved doesn't have $defs
    const resolved = {
      properties: {
        home: {
          type: 'object',
          properties: {
            street: { type: 'string' }
          }
        }
      }
    } as any;

    const sourceIsObject = true;

    const result = produceResolvedCache(resolved, sourceIsObject, source) as any;

    assertBoolean(result !== undefined, true, false);
    assertBoolean(result.$defs !== undefined, true, false);
    assertBoolean(result.$defs.address !== undefined, true, false);
  });

  it('does not mutate source $defs (deep copy)', async () => {
    const source = {
      $defs: {
        config: {
          type: 'object',
          properties: {
            timeout: { type: 'number' }
          }
        }
      },
      properties: {
        settings: { $ref: '#/$defs/config' }
      }
    } as any;

    const originalDefsString = JSON.stringify(source.$defs);

    const resolved = { ...source };
    const sourceIsObject = true;

    const result = produceResolvedCache(resolved, sourceIsObject, source) as any;

    // Result should have $defs
    assertBoolean(result.$defs !== undefined, true, false);

    // Source should be unchanged
    assertEqual(JSON.stringify(source.$defs), originalDefsString, false, false);

    // Result's $defs should be a different object (deep copy, not reference)
    if (result.$defs && source.$defs) {
      assertEqual(result.$defs, source.$defs, false, true);
    }
  });
});
