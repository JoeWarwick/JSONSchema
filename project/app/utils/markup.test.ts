import { describe, test } from 'node:test';
import { arrayContaining, assertBoolean, assertContains, assertEqual, assertPartial } from '~/test/node-test-helpers';
import * as fs from 'fs';
import * as path from 'path';
import { detectMarkupLanguageFromPath, parseMarkup, serializeMarkup } from './markup';

describe('markup', () => {
  test('detects markup language from file path', () => {
    assertEqual(detectMarkupLanguageFromPath('schema.yaml'), 'yaml', false, false);
    assertEqual(detectMarkupLanguageFromPath('schema.yml'), 'yaml', false, false);
    assertEqual(detectMarkupLanguageFromPath('schema.xml'), 'xml', false, false);
    assertEqual(detectMarkupLanguageFromPath('schema.json'), 'json', false, false);
    assertEqual(detectMarkupLanguageFromPath('schema'), 'json', false, false);
  });

  test('parses YAML into plain JS values', () => {
    const parsed = parseMarkup(`name: Example
enabled: true
items:
  - one
  - two
`, 'yaml') as Record<string, unknown>;

    assertEqual(parsed, {
      name: 'Example',
      enabled: true,
      items: ['one', 'two'],
    }, true, false);
  });

  test('serializes plain JS values to YAML', () => {
    const yaml = serializeMarkup({ name: 'Example', count: 2, enabled: false }, 'yaml');

    assertContains(yaml, 'name: Example');
    assertContains(yaml, 'count: 2');
    assertContains(yaml, 'enabled: false');
  });

  test('parses namespaced XML Schema into a plain object tree and round-trips it', () => {
    const fixturePath = path.resolve(process.cwd(), 'public/schemas/EigerModelType.xsd');
    const xml = fs.readFileSync(fixturePath, 'utf-8');

    const parsed = parseMarkup(xml, 'xml') as Record<string, any>;
    const root = parsed['xs:schema'];

    assertBoolean(root, true, false);
    assertPartial(root['@attributes'], {
      xmlns: 'http://schemas.datacontract.org/2004/07/RPFabric.Core.Data',
      'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
      targetNamespace: 'http://schemas.datacontract.org/2004/07/RPFabric.Core.Data',
      elementFormDefault: 'qualified',
      attributeFormDefault: 'unqualified',
    }, false);
    assertEqual(Array.isArray(root['xs:element']), true, false, false);
    assertEqual((root['xs:element'] as any[]).map(entry => entry['@attributes']?.name), arrayContaining(['UpgradeStep', 'ModelType', 'Transformations', 'Field', 'Enum']), true, false);

    const serialized = serializeMarkup(parsed, 'xml');
    assertContains(serialized, '<xs:schema');
    assertContains(serialized, 'targetNamespace="http://schemas.datacontract.org/2004/07/RPFabric.Core.Data"');
    assertContains(serialized, 'xmlns:xs="http://www.w3.org/2001/XMLSchema"');

    const reparsed = parseMarkup(serialized, 'xml') as Record<string, any>;
    assertPartial(reparsed['xs:schema']['@attributes'], {
      targetNamespace: 'http://schemas.datacontract.org/2004/07/RPFabric.Core.Data',
      'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
    }, false);
  });

  test('normalizes a default-namespace XML Schema for graph use and round-trips it', () => {
    const parsed = parseMarkup(`<schema xmlns="http://www.w3.org/2001/XMLSchema" targetNamespace="urn:example">
  <element name="root" type="string"/>
</schema>`, 'xml') as Record<string, any>;

    assertBoolean(parsed['xs:schema'], true, false);
    assertEqual(parsed['xs:schema']['xs:element']['@attributes'].name, 'root', false, false);
    assertEqual(parsed['xs:schema']['@attributes']['xmlns:xs'], 'http://www.w3.org/2001/XMLSchema', false, false);

    const serialized = serializeMarkup(parsed, 'xml');
    assertContains(serialized, '<xs:schema');
    assertContains(serialized, '<xs:element');
    assertContains(serialized, 'xmlns:xs="http://www.w3.org/2001/XMLSchema"');
  });
});