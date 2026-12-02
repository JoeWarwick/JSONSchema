import { describe, test } from 'node:test';
import { assertBoolean, assertEqual, assertMatches } from '~/test/node-test-helpers';
import { validateValueAgainstSchema, flattenSchemaAllOf } from './validation';

describe('validateValueAgainstSchema', () => {
  test('allows empty values', () => {
    assertEqual(validateValueAgainstSchema('', { type: 'string' }), null, false, false);
    assertEqual(validateValueAgainstSchema(null, { type: 'string' }), null, false, false);
  });

  test('validates enum membership', () => {
    const schema = { enum: ['a', 'b'] } as any;
    assertEqual(validateValueAgainstSchema('a', schema), null, false, false);
    const err = validateValueAgainstSchema('c', schema);
    assertMatches(err, /one of/i);
  });

  test('validates types', () => {
    assertMatches(validateValueAgainstSchema('x', { type: 'number' } as any), /number/i);
    assertEqual(validateValueAgainstSchema(3, { type: 'number' } as any), null, false, false);
    assertEqual(validateValueAgainstSchema({}, { type: 'object' } as any), null, false, false);
  });

  test('validates pattern', () => {
    const schema = { type: 'string', pattern: '^abc$' } as any;
    assertEqual(validateValueAgainstSchema('abc', schema), null, false, false);
    assertMatches(validateValueAgainstSchema('ab', schema), /pattern/i);
  });

  test('validates common formats', () => {
    assertEqual(validateValueAgainstSchema('2020-01-01T12:00:00Z', { format: 'date-time' } as any), null, false, false);
    assertEqual(validateValueAgainstSchema('2020-01-01', { format: 'date' } as any), null, false, false);
    assertEqual(validateValueAgainstSchema('12:34:56', { format: 'time' } as any), null, false, false);
    assertEqual(validateValueAgainstSchema('a@b.com', { format: 'email' } as any), null, false, false);
    assertEqual(validateValueAgainstSchema('http://example.com', { format: 'uri' } as any), null, false, false);
    assertEqual(validateValueAgainstSchema('127.0.0.1', { format: 'ipv4' } as any), null, false, false);
    assertEqual(validateValueAgainstSchema('550e8400-e29b-41d4-a716-446655440000', { format: 'uuid' } as any), null, false, false);

    assertMatches(validateValueAgainstSchema('not-a-date', { format: 'date-time' } as any), /date-time/i);
    assertMatches(validateValueAgainstSchema('not-email', { format: 'email' } as any), /email/i);
    assertMatches(validateValueAgainstSchema('999.999.999.999', { format: 'ipv4' } as any), /IPv4/i);
  });

  test('validates oneOf union semantics', () => {
    const schema = { oneOf: [{ type: 'string' }, { type: 'number' }] } as any;
    assertEqual(validateValueAgainstSchema('abc', schema), null, false, false);
    assertEqual(validateValueAgainstSchema(123, schema), null, false, false);
    const err = validateValueAgainstSchema(true, schema);
    assertMatches(err, /oneOf|exactly one/i);
  });

  test('flattens allOf using merge helper', () => {
    const schema = {
      allOf: [
        { type: 'object', properties: { a: { type: 'string' } } },
        { properties: { b: { type: 'number' } } }
      ]
    } as any;
    const merged = flattenSchemaAllOf(schema);
    assertBoolean(merged !== undefined, true, false);
    assertBoolean((merged as any).properties !== undefined, true, false);
    assertBoolean((merged as any).properties.a !== undefined, true, false);
    assertBoolean((merged as any).properties.b !== undefined, true, false);
  });
});
