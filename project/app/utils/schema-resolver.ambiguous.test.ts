import { describe, test } from 'node:test';
import { assertBoolean, assertEqual } from '~/test/node-test-helpers';
import { rehydrateSchema } from "~/utils/schema-resolver";

describe('schema-resolver ambiguous mapping heuristics', () => {
  test('tie-breaker picks alphabetical def when overlap scores equal', () => {
    const original = {
      $defs: {
        apple: {
          type: 'object',
          properties: {
            common: { type: 'string' },
            appleOnly: { type: 'number' }
          }
        },
        banana: {
          type: 'object',
          properties: {
            common: { type: 'string' },
            bananaOnly: { type: 'boolean' }
          }
        }
      }
    } as any;

    // Editor produced an anonymous inlined resolved payload (no def keys)
    // that contains `common` and `extra`. Both defs overlap equally on `common`.
    const resolved = {
      type: 'object',
      properties: {
        common: { type: 'string', maxLength: 10 },
        extra: { type: 'number' }
      }
    } as any;

    const out = rehydrateSchema(original as any, resolved as any) as any;

    // Tie-breaker should pick 'apple' (alphabetical) and merge `common.maxLength` into it
    assertBoolean(out.$defs, true, false);
    assertBoolean(out.$defs.apple, true, false);
    assertEqual(out.$defs.apple.properties.common.maxLength, 10, false, false);
    // Ensure banana was not modified with the maxLength
    assertEqual(out.$defs.banana.properties.common.maxLength, undefined, false, false);
  });
});
