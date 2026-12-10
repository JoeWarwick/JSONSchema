import { describe, it } from 'node:test';
import { arrayContaining, assertBoolean, assertEqual, objectContaining } from '~/test/node-test-helpers';
import { readFileSync } from 'fs';
import { compileSchema } from './schema-compiler';
import { parseMarkup } from './markup';

describe('XSLT 1.0 authoring schema in form tools', () => {
  const parsed = parseMarkup(readFileSync('public/schemas/schema-for-xslt10.xsd', 'utf-8'), 'xml');
  if (!parsed || typeof parsed !== 'object' || !('xs:schema' in parsed)) {
    throw new Error('Expected an XML Schema document.');
  }
  const compiled = compileSchema(parsed['xs:schema']);

  it('indexes stylesheet roots and XSLT 1.0 instructions but not later instructions', () => {
    assertBoolean(compiled.getElement('stylesheet') !== undefined, true, false);
    assertBoolean(compiled.getElement('transform') !== undefined, true, false);
    assertBoolean(compiled.getElement('apply-templates') !== undefined, true, false);
    assertEqual(compiled.getElement('sequence'), undefined, false, false);
  });

  it('exposes a required fixed version and enum controls for authoring', () => {
    assertEqual(compiled.getType('stylesheet')?.attributes, arrayContaining([
      objectContaining({ name: 'version', use: 'required', fixed: '1.0' }),
    ]), true, false);
    assertEqual(compiled.getEnumerations('yes-no'), ['yes', 'no'], true, false);
    assertEqual(compiled.getEnumerations('number-level'), ['single', 'multiple', 'any'], true, false);
  });
});
