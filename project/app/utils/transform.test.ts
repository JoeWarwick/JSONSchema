import { describe, it } from 'node:test';
import { assertComparison, assertContains, assertEqual, assertLength, assertThrows, each } from '~/test/node-test-helpers';
import {
  emptyTransform, flattenTransformNodes, generateXslt, MAX_XML_LENGTH, parseTransform,
  parseTransformXml, xmlStructure, OUTPUT_BUNDLE_NAMESPACE, readTransformResults, transformOutputs,
  type TransformDefinition, type TransformDatasource, type MappingRule,
} from './transform';

export function fixtureDatasource(xml: string, name: string): TransformDatasource {
  return { workbenchId: name, name, revision: xml, xml, schema: '', rootElement: new DOMParser().parseFromString(xml, 'application/xml').documentElement.localName };
}

export function fixtureDefinition(): TransformDefinition {
  return {
    ...emptyTransform(),
    source: fixtureDatasource('<orders xmlns="urn:source"><order id="7"><name>Alice</name></order><order id="8"><name>Bob</name></order></orders>', 'Orders'),
    target: fixtureDatasource('<invoices xmlns="urn:target"><invoice code=""><customer/></invoice><invoice code=""><customer/></invoice></invoices>', 'Invoices'),
  };
}

export function fixtureMapping(definition: TransformDefinition, sourceName: string, targetName: string, mode: MappingRule['mode'] = 'value'): MappingRule {
  const source = flattenTransformNodes(xmlStructure(definition.source!.xml)).find(node => node.label === sourceName)!;
  const target = flattenTransformNodes(xmlStructure(definition.target!.xml)).find(node => node.label === targetName)!;
  return { id: `${sourceName}-${targetName}`, source: source.id, target: target.id, mode, constant: '' };
}

describe('Transform XML mapping', () => {
  it('deduplicates repeated nodes and retains fields observed in later instances', () => {
    const nodes = flattenTransformNodes(xmlStructure('<root><row><a/></row><row><b/></row></root>'));
    assertEqual(nodes.map(node => node.label), ['root', 'row', 'a', 'b'], true, false);
    assertEqual(nodes[1].repeated, true, false, false);
  });

  it('generates namespace-aware XSLT 1.0 with relative repeated contexts and attributes before elements', () => {
    const definition = fixtureDefinition();
    definition.mappings = [
      fixtureMapping(definition, 'order', 'invoice', 'repeat'),
      fixtureMapping(definition, '@id', '@code'),
      fixtureMapping(definition, 'name', 'customer'),
    ];
    const xslt = generateXslt(definition);
    assertContains(xslt, 'version="1.0"');
    assertContains(xslt, '<xsl:apply-templates');
    assertContains(xslt, '<xsl:template match="*" mode="mapping-1">');
    assertContains(xslt, 'xsl:for-each', true);
    assertContains(xslt, 'name="invoice" namespace="urn:target"');
    assertContains(xslt, "namespace-uri()='urn:source'");
    assertContains(xslt, `select="@*[local-name()='id'`);
    assertContains(xslt, '&apos;', true);
    assertComparison(xslt.indexOf('name="code"'), xslt.indexOf('name="customer"'), '<', false);
    assertEqual(parseTransformXml(xslt).documentElement.localName, 'stylesheet', false, false);
    assertEqual(generateXslt(definition), xslt, false, false);
  });

  it('supports constant escaping and text values alongside mapped attributes', () => {
    const definition: TransformDefinition = {
      ...emptyTransform(), source: fixtureDatasource('<a code="9">Text</a>', 'Source'),
      target: fixtureDatasource('<b code="">Example</b>', 'Target'),
    };
    definition.mappings = [
      fixtureMapping(definition, 'a', 'b'),
      { ...fixtureMapping(definition, '@code', '@code', 'constant'), constant: '<hello & "world">' },
    ];
    const xslt = generateXslt(definition);
    assertContains(xslt, '&lt;hello &amp; &quot;world&quot;&gt;');
    assertComparison(xslt.indexOf('<xsl:attribute'), xslt.indexOf('<xsl:value-of'), '<', false);
  });

  it('dispatches nested repeating groups relative to their enclosing source template', () => {
    const definition: TransformDefinition = {
      ...emptyTransform(),
      source: fixtureDatasource('<orders><order><lines><line><sku>A</sku></line><line><sku>B</sku></line></lines></order><order><lines><line><sku>C</sku></line></lines></order></orders>', 'Source'),
      target: fixtureDatasource('<invoices><invoice><items><item><code/></item><item><code/></item></items></invoice><invoice><items><item><code/></item></items></invoice></invoices>', 'Target'),
    };
    definition.mappings = [
      { ...fixtureMapping(definition, 'order', 'invoice', 'repeat'), templateMode: 'invoices' },
      { ...fixtureMapping(definition, 'line', 'item', 'repeat'), templateMode: 'invoice-items' },
      fixtureMapping(definition, 'sku', 'code'),
    ];
    const stylesheet = parseTransformXml(generateXslt(definition));
    const ns = 'http://www.w3.org/1999/XSL/Transform';
    const calls = Array.from(stylesheet.getElementsByTagNameNS(ns, 'apply-templates'));
    assertLength(calls, 2, false);
    const nestedCall = calls.find(call => call.getAttribute('mode') === 'invoice-items')!;
    assertEqual(nestedCall.getAttribute('select'), "*[local-name()='lines' and namespace-uri()='']/*[local-name()='line' and namespace-uri()='']", false, false);
    const parentTemplate = Array.from(stylesheet.getElementsByTagNameNS(ns, 'template'))
      .find(template => template.contains(nestedCall));
    assertEqual(parentTemplate?.getAttribute('mode'), 'invoices', false, false);
    const value = stylesheet.getElementsByTagNameNS(ns, 'value-of')[0];
    assertEqual(value.getAttribute('select'), "*[local-name()='sku' and namespace-uri()='']", false, false);
    assertContains(generateXslt(definition), 'xsl:for-each', true);
  });

  it('uses distinct modes when one source collection maps to multiple target collections', () => {
    const definition: TransformDefinition = {
      ...emptyTransform(),
      source: fixtureDatasource('<root><row><name>A</name></row><row><name>B</name></row></root>', 'Source'),
      target: fixtureDatasource('<output><first><entry><label/></entry></first><second><copy><text/></copy></second></output>', 'Target'),
    };
    definition.mappings = [
      fixtureMapping(definition, 'row', 'entry', 'repeat'),
      fixtureMapping(definition, 'name', 'label'),
      fixtureMapping(definition, 'row', 'copy', 'repeat'),
      fixtureMapping(definition, 'name', 'text'),
    ];
    const ns = 'http://www.w3.org/1999/XSL/Transform';
    const xslt = generateXslt(definition);
    const stylesheet = parseTransformXml(xslt);
    const calls = Array.from(stylesheet.getElementsByTagNameNS(ns, 'apply-templates'));
    assertEqual(calls.map(call => call.getAttribute('mode')), ['mapping-1', 'mapping-2'], true, false);
    assertEqual(calls[0].getAttribute('select'), calls[1].getAttribute('select'), false, false);
    assertLength(stylesheet.getElementsByTagNameNS(ns, 'template'), 3, false);
    definition.mappings.reverse();
    assertEqual(generateXslt(definition), xslt, false, false);

    const firstGroup = definition.mappings.find(rule => rule.id === 'row-entry')!;
    firstGroup.templateMode = ' mapping-2 ';
    const namedXslt = generateXslt(definition);
    const namedStylesheet = parseTransformXml(namedXslt);
    assertEqual(Array.from(namedStylesheet.getElementsByTagNameNS(ns, 'apply-templates'))
      .map(call => call.getAttribute('mode')), ['mapping-2', 'mapping-3'], true, false);
    assertEqual(Array.from(namedStylesheet.getElementsByTagNameNS(ns, 'template'))
      .map(template => template.getAttribute('mode')), [null, 'mapping-2', 'mapping-3'], true, false);
    definition.mappings.reverse();
    assertEqual(generateXslt(definition), namedXslt, false, false);
    definition.mappings.find(rule => rule.id === 'row-copy')!.templateMode = 'mapping-2';
    assertThrows(() => generateXslt(definition), 'already used', false);
  });

  each(it, ['9invoice', 'two words', 'prefix:invoice', 'bad"mode', 'a/b', 'a&b'])('rejects invalid template mode %s', templateMode => {
    const definition = fixtureDefinition();
    definition.mappings = [{ ...fixtureMapping(definition, 'order', 'invoice', 'repeat'), templateMode }];
    assertThrows(() => generateXslt(definition), 'Invalid template mode', false);
  });

  it('treats blank modes as automatic and ignores template modes on value mappings', () => {
    const definition = fixtureDefinition();
    definition.mappings = [
      { ...fixtureMapping(definition, 'order', 'invoice', 'repeat'), templateMode: '  ' },
      { ...fixtureMapping(definition, 'name', 'customer'), templateMode: 'not a template' },
    ];
    assertContains(generateXslt(definition), 'mode="mapping-1"');
    assertContains(generateXslt(definition), 'not a template', true);
    definition.mappings[0].templateMode = '_Invoice.items-2';
    assertContains(generateXslt(definition), 'mode="_Invoice.items-2"');
  });

  it('requires explicit repeating group rules and flags stale source/target mappings', () => {
    const definition = fixtureDefinition();
    definition.mappings = [fixtureMapping(definition, 'name', 'customer')];
    assertThrows(() => generateXslt(definition), 'repeating group', false);
    definition.mappings.unshift(fixtureMapping(definition, 'order', 'invoice', 'repeat'));
    definition.mappings[1].source = 'missing';
    assertThrows(() => generateXslt(definition), 'source field no longer exists', false);
    definition.mappings[1].target = 'missing';
    assertThrows(() => generateXslt(definition), 'target field no longer exists', false);
  });

  it('rejects duplicate target mappings instead of silently choosing one', () => {
    const definition = fixtureDefinition();
    const rule = fixtureMapping(definition, 'order', 'invoice', 'repeat');
    definition.mappings = [rule, { ...rule, id: 'duplicate' }];
    assertThrows(() => generateXslt(definition), 'Multiple mappings', false);
  });

  it('prevents repeating the document root and producing multiple XML documents', () => {
    const definition = fixtureDefinition();
    definition.mappings = [fixtureMapping(definition, 'order', 'invoices', 'repeat')];
    assertThrows(() => generateXslt(definition), 'document root', false);
  });

  it('quotes namespace URIs containing apostrophes and double quotes in XPath expressions', () => {
    const definition: TransformDefinition = {
      ...emptyTransform(),
      source: fixtureDatasource('<a xmlns="urn:it&apos;s&quot;quoted">value</a>', 'Source'),
      target: fixtureDatasource('<b/>', 'Target'),
    };
    definition.mappings = [fixtureMapping(definition, 'a', 'b')];
    const xslt = generateXslt(definition);
    assertContains(xslt, 'concat(');
    assertContains(xslt, '&apos;', true);
    assertContains(xslt, '&quot;');
    const stylesheet = parseTransformXml(xslt);
    assertEqual(stylesheet.documentElement.localName, 'stylesheet', false, false);
    const select = stylesheet.getElementsByTagNameNS('http://www.w3.org/1999/XSL/Transform', 'value-of')[0].getAttribute('select');
    assertEqual(select, `/*[local-name()='a' and namespace-uri()=concat('urn:it', "'", 's"quoted')]`, false, false);
  });

  it('round-trips a definition and rejects invalid saved definitions', () => {
    const definition = fixtureDefinition();
    definition.mappings = [fixtureMapping(definition, 'order', 'invoice', 'repeat')];
    assertEqual(parseTransform(JSON.stringify(definition)), definition, true, false);
    definition.mappings[0].templateMode = 'invoices';
    assertEqual(parseTransform(JSON.stringify(definition)), definition, true, false);
    assertThrows(() => parseTransform(JSON.stringify({
      ...definition, mappings: [{ ...definition.mappings[0], templateMode: 42 }],
    })), 'Invalid', false);
    assertThrows(() => parseTransform('{"version":2}'), 'unsupported', false);
    assertThrows(() => parseTransform(JSON.stringify({ ...definition, mappings: [{ mode: 'javascript' }] })), 'Invalid', false);
  });

  it('bundles outputs using isolated functional modes and preserves existing single-output generation', () => {
    const definition = fixtureDefinition();
    definition.mappings = [
      { ...fixtureMapping(definition, 'order', 'invoice', 'repeat'), templateMode: 'records' },
      fixtureMapping(definition, 'name', 'customer'),
    ];
    const single = generateXslt(definition);
    definition.outputs = [{ id: 'other', name: 'Second output', target: definition.target, mappings: definition.mappings }];
    const stylesheet = parseTransformXml(generateXslt(definition));
    const ns = 'http://www.w3.org/1999/XSL/Transform';
    assertLength(stylesheet.getElementsByTagNameNS(OUTPUT_BUNDLE_NAMESPACE, 'document'), 2, false);
    assertEqual(Array.from(stylesheet.getElementsByTagNameNS(ns, 'apply-templates')).map(element => element.getAttribute('mode')), ['output-1-records', 'output-2-records'], true, false);
    assertLength(Array.from(stylesheet.getElementsByTagNameNS(ns, 'template')).filter(element => element.getAttribute('match') === '/'), 1, false);
    assertEqual(generateXslt({ ...definition, outputs: [] }), single, false, false);
    assertEqual(parseTransform(JSON.stringify(definition)), definition, true, false);
    definition.outputs[0].mappings = [];
    assertThrows(() => generateXslt(definition), 'Second output: Add at least one mapping', false);
  });

  it('rejects duplicate/reserved output IDs, malformed mappings and over-limit definitions', () => {
    const definition = fixtureDefinition();
    const output = { id: 'second', name: 'Second', target: definition.target, mappings: [] };
    assertThrows(() => parseTransform(JSON.stringify({ ...definition, outputs: [output, output] })), 'unique', false);
    assertThrows(() => parseTransform(JSON.stringify({ ...definition, outputs: [{ ...output, id: 'primary' }] })), 'Invalid', false);
    assertThrows(() => parseTransform(JSON.stringify({ ...definition, outputs: [{ ...output, mappings: [{}] }] })), 'Invalid', false);
    assertThrows(() => parseTransform(JSON.stringify({
      ...definition, outputs: Array.from({ length: 16 }, (_, index) => ({ ...output, id: `output-${index}` })),
    })), '16 outputs', false);
    definition.mappings = [
      fixtureMapping(definition, 'order', 'invoice', 'repeat'), fixtureMapping(definition, 'name', 'customer'),
    ];
    definition.outputs = Array.from({ length: 15 }, (_, index) => ({
      ...output, id: `output-${index}`, mappings: definition.mappings,
    }));
    assertLength(transformOutputs(parseTransform(JSON.stringify(definition))), 16, false);
    assertLength(parseTransformXml(generateXslt(definition)).getElementsByTagNameNS(OUTPUT_BUNDLE_NAMESPACE, 'document'), 16, false);
  });

  it('unpacks expected results in definition order, retaining namespaces and target schemas', () => {
    const definition = fixtureDefinition();
    definition.target!.schema = '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"/>';
    definition.outputs = [{ id: 'second', name: 'Other', target: definition.target, mappings: [] }];
    const results = readTransformResults(`<b:outputs xmlns:b="${OUTPUT_BUNDLE_NAMESPACE}" xmlns:t="urn:target">
      <b:document id="second"><t:invoices><t:invoice/></t:invoices></b:document>
      <b:document id="primary"><t:invoices><t:invoice code="7"/></t:invoices></b:document>
    </b:outputs>`, definition);
    assertEqual(results.map(result => result.id), ['primary', 'second'], true, false);
    assertEqual(results[0].schema, definition.target!.schema, false, false);
    assertEqual(parseTransformXml(results[0].xml).documentElement.namespaceURI, 'urn:target', false, false);
    assertEqual(transformOutputs(definition).map(output => output.name), ['Invoices', 'Other'], true, false);
  });

  each(it, [
    '<wrong/>',
    '<b:outputs/>',
    '<b:outputs><b:document id="primary"><one/></b:document><b:document id="primary"><two/></b:document></b:outputs>',
    '<b:outputs><b:document id="primary"><one/><two/></b:document><b:document id="second"><two/></b:document></b:outputs>',
    '<b:outputs><b:document id="primary">text<one/></b:document><b:document id="second"><two/></b:document></b:outputs>',
    '<b:outputs><![CDATA[unexpected]]><b:document id="primary"><one/></b:document><b:document id="second"><two/></b:document></b:outputs>',
    '<b:outputs><b:document id="unknown"><one/></b:document><b:document id="second"><two/></b:document></b:outputs>',
  ])('rejects malformed or incomplete bundles instead of importing partial results (%#)', body => {
    const definition = fixtureDefinition();
    definition.outputs = [{ id: 'second', name: 'Other', target: definition.target, mappings: [] }];
    const xml = body.replace(/<([a-z]+:)?([a-z]+)(?=[ />])/, `$& xmlns:b="${OUTPUT_BUNDLE_NAMESPACE}"`);
    assertThrows(() => readTransformResults(xml, definition), undefined, false);
  });

  each(it, ['<broken>', '<!DOCTYPE root [<!ENTITY value "bad">]><root>&value;</root>', 'x'.repeat(MAX_XML_LENGTH + 1)])('rejects malformed, DTD or oversized XML (%#)', xml => {
    assertThrows(() => parseTransformXml(xml), undefined, false);
  });
});
