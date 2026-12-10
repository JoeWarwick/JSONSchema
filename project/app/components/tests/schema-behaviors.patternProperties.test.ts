import { describe, test } from 'node:test';
import { assertBoolean, assertContains, assertEqual } from '~/test/node-test-helpers';
import {
  addPatternPropertyToSchema,
  removePatternPropertyFromSchema,
  renamePatternPropertyInSchema,
  updatePatternPropertyInSchema,
} from '../schema-behaviors';

describe('patternProperties helpers', () => {
  test('adds a pattern property to an empty schema', () => {
    const schema = { type: 'object' } as Record<string, unknown>;
    const next = addPatternPropertyToSchema(schema);
    assertBoolean(next.patternProperties !== undefined, true, false);
    const keys = Object.keys(next.patternProperties as Record<string, unknown>);
    assertEqual(keys.length, 1, false, false);
    const subschema = (next.patternProperties as Record<string, any>)[keys[0]];
    assertEqual(subschema, { type: 'string' }, true, false);
  });

  test('adds a unique key when pattern already exists', () => {
    const schema = { type: 'object', patternProperties: { '^pattern$': { type: 'string' } } } as Record<string, any>;
    const next = addPatternPropertyToSchema(schema);
    const keys = Object.keys(next.patternProperties as Record<string, unknown>);
    assertEqual(keys.length, 2, false, false);
    // second key should not be the same as first
    assertEqual(keys[1], '^pattern$', false, true);
  });

  test('removes a pattern property and cleans up when empty', () => {
    const schema = { type: 'object', patternProperties: { '^pat$': { type: 'string' } } } as Record<string, any>;
    const next = removePatternPropertyFromSchema(schema, '^pat$');
    assertEqual(next.patternProperties, undefined, false, false);
  });

  test('updates an existing pattern property subschema', () => {
    const schema = { type: 'object', patternProperties: { '^pat$': { type: 'string' } } } as Record<string, any>;
    const newSub = { type: 'number', minimum: 0 };
    const next = updatePatternPropertyInSchema(schema, '^pat$', newSub);
    assertEqual((next.patternProperties as Record<string, any>)['^pat$'], newSub, true, false);
  });

  test('renames a pattern property key', () => {
    const schema = { type: 'object', patternProperties: { '^old$': { type: 'string' } } } as Record<string, any>;
    const next = renamePatternPropertyInSchema(schema, '^old$', '^new$');
    assertEqual(next.patternProperties, { '^new$': { type: 'string' } }, true, false);
  });

  test('enforces uniqueness when renaming pattern property key', () => {
    const schema = { 
      type: 'object', 
      patternProperties: { 
        '^pat1$': { type: 'string' },
        '^pat2$': { type: 'number' }
      } 
    } as Record<string, any>;
    // try to rename pat1 to pat2
    const next = renamePatternPropertyInSchema(schema, '^pat1$', '^pat2$');
    // should have both, but with suffix on the new one
    const patternProperties = next.patternProperties as Record<string, unknown>;
    const keys = Object.keys(patternProperties);
    assertContains(keys, '^pat2$');
    assertContains(keys, '^pat2$_1');
    assertEqual(patternProperties['^pat2$'], { type: 'number' }, true, false);
    assertEqual(patternProperties['^pat2$_1'], { type: 'string' }, true, false);
  });
});