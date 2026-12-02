import { describe, it } from 'node:test';
import { assertBoolean, assertEqual, objectContaining } from '~/test/node-test-helpers';
import { getEditorSchema } from './schemaReducer';
import type { SchemaState } from './schemaReducer';

/**
 * Test for mutation issue where getEditorSchema would cause state.resolvedCache
 * to lose $defs after being called (due to shared object references).
 * 
 * Scenario from issue: 
 * - Initial: rootSchema has defs, schema doesn't
 * - During render: both have defs (mutation leaked)
 * - After render: schema has defs, rootSchema lost them (mutation persisted)
 */
describe('schemaReducer - mutation prevention', () => {
  it('getEditorSchema should not mutate state.resolvedCache', () => {
    // Create a schema with $defs
    const resolvedCacheWithDefs = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        age: { type: 'number' }
      },
      $defs: {
        Person: {
          type: 'object',
          properties: {
            firstName: { type: 'string' },
            lastName: { type: 'string' }
          }
        }
      }
    } as any;

    // Deep clone to verify object reference integrity
    const originalDefsJson = JSON.stringify(resolvedCacheWithDefs.$defs);
    const resolvedCacheRef = resolvedCacheWithDefs; // Keep reference to original

    const state: SchemaState = {
      source: null,
      resolvedCache: resolvedCacheWithDefs,
      sourceIsObject: true,
      derefInProgress: false
    };

    // Call getEditorSchema multiple times (simulate re-renders)
    for (let i = 0; i < 3; i++) {
      const editorSchema = getEditorSchema(state) as any;
      const rootSchema = state.resolvedCache as any;

      // Verify editorSchema does NOT have $defs
      assertEqual(editorSchema.$defs, undefined, false, false);
      assertBoolean(editorSchema.properties !== undefined, true, false);

      // Verify state.resolvedCache STILL HAS $defs (not mutated)
      assertBoolean(rootSchema.$defs !== undefined, true, false);
      assertEqual(rootSchema.$defs, resolvedCacheWithDefs.$defs, true, false);

      // Verify the $defs content is unchanged
      assertEqual(JSON.stringify(rootSchema.$defs), originalDefsJson, false, false);

      // Verify we didn't accidentally share references
      assertEqual((editorSchema as any) === state.resolvedCache, false, false, false);
      assertEqual((editorSchema as any).properties === rootSchema.properties, false, false, false);
    }

    // Triple-check: original ref should still have $defs
    assertBoolean(resolvedCacheRef.$defs !== undefined, true, false);
  });

  it('editorSchema and rootSchema should be independent objects', () => {
    const resolvedCache = {
      type: 'object',
      properties: {
        on: { type: 'string' }
      },
      $defs: {
        Event: {
          type: 'object',
          properties: {
            name: { type: 'string' }
          }
        }
      }
    } as any;

    const state: SchemaState = {
      source: null,
      resolvedCache,
      sourceIsObject: true,
      derefInProgress: false
    };

    const editorSchema = getEditorSchema(state) as any;
    const rootSchema = state.resolvedCache as any;

    // Both should be objects
    assertEqual(editorSchema, objectContaining({ type: 'object' }), true, false);
    assertEqual(state.resolvedCache, objectContaining({ type: 'object' }), true, false);

    // But they should NOT be the same reference
    assertEqual(editorSchema, state.resolvedCache, false, true);

    // editorSchema should NOT have $defs
    assertEqual(editorSchema.$defs, undefined, false, false);

    // rootSchema SHOULD have $defs
    assertBoolean(rootSchema.$defs !== undefined, true, false);
    assertBoolean(rootSchema.$defs.Event !== undefined, true, false);

    // Mutating editorSchema should not affect resolved cache
    (editorSchema as any).mutated = true;
    assertEqual((state.resolvedCache as any).mutated, undefined, false, false);
  });

  it('should handle nested properties without losing $defs across renders', () => {
    const resolvedCache = {
      type: 'object',
      properties: {
        user: {
          type: 'object',
          properties: {
            name: { type: 'string' }
          }
        }
      },
      $defs: {
        User: { type: 'object' }
      }
    } as any;

    const state: SchemaState = {
      source: null,
      resolvedCache,
      sourceIsObject: true,
      derefInProgress: false
    };

    // Simulate multiple render cycles
    const editorSchemas = [];
    for (let i = 0; i < 5; i++) {
      editorSchemas.push(getEditorSchema(state) as any);
    }

    // Check all editor schemas
    editorSchemas.forEach((schema) => {
      assertEqual(schema.$defs, undefined, false, false);
      assertBoolean(schema.properties?.user !== undefined, true, false);
    });

    // Check state.resolvedCache still intact
    const rootSchema = state.resolvedCache as any;
    assertBoolean(rootSchema.$defs !== undefined, true, false);
    assertBoolean(rootSchema.$defs.User !== undefined, true, false);
    assertBoolean(rootSchema.properties.user !== undefined, true, false);

    // Verify all editor schemas differ from state
    editorSchemas.forEach((schema) => {
      assertEqual(schema, state.resolvedCache, false, true);
      assertEqual(schema.properties, rootSchema.properties, false, true);
    });
  });
});
