import { describe, test } from 'node:test';
import { assertBoolean, assertEqual } from '~/test/node-test-helpers';
import schemaReducer, { initialSchemaState, SET_RESOLVED_CACHE, isSchemaImported } from '../schemaReducer';

describe('schemaReducer provenance', () => {
  test('inlined defs get __from set to the original $ref', () => {
    const initial = initialSchemaState(null);
    const resolved = {
      properties: {
        person: { $ref: '#/$defs/User' }
      },
      $defs: {
        User: { type: 'object', properties: { name: { type: 'string' } } }
      }
    };
    const next = schemaReducer(initial, { type: SET_RESOLVED_CACHE, payload: resolved } as any);
    assertBoolean(next, true, false);
    const person = (next.resolvedCache as any).properties && (next.resolvedCache as any).properties.person;
    assertBoolean(person, true, false);
    // The inlined person should carry a __from marker with the original ref
    assertEqual(person.__from, '#/$defs/User', false, false);
  });

  test('inlined object property ref gets __from set to the original $ref', () => {
    const initial = initialSchemaState(null);
    const resolved = {
      type: 'object',
      properties: {
        address: { $ref: '#/$defs/Address' }
      },
      $defs: {
        Address: { type: 'object', properties: { street: { type: 'string' } } }
      }
    };
    const next = schemaReducer(initial, { type: SET_RESOLVED_CACHE, payload: resolved } as any);
    assertBoolean(next, true, false);
    const address = (next.resolvedCache as any).properties && (next.resolvedCache as any).properties.address;
    assertBoolean(address, true, false);
    // The inlined address should carry a __from marker with the original ref
    assertEqual(address.__from, '#/$defs/Address', false, false);
  });

  test('isSchemaImported reports true for an inlined property by path', () => {
    const initial = initialSchemaState(null);
    const resolved = {
      type: 'object',
      properties: {
        address: { $ref: '#/$defs/Address' }
      },
      $defs: {
        Address: { type: 'object', properties: { street: { type: 'string' } } }
      }
    };
    const next = schemaReducer(initial, { type: SET_RESOLVED_CACHE, payload: resolved } as any);
    assertBoolean(next, true, false);
    // Pass the reducer state and the path to the property — should report imported
    assertEqual(isSchemaImported(next, ['address']), true, false, false);
  });
});
