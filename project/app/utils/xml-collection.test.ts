import { describe, it } from 'node:test';
import { assertEqual, assertLength, assertThrows, each } from '~/test/node-test-helpers';
import { createXmlCollection } from './xml-collection';
import { parseTransformXml } from './transform';

const XSD = 'http://www.w3.org/2001/XMLSchema';

describe('XML collection creation', () => {
  it('wraps one existing record without changing its contents or namespace', () => {
    const xml = '<p:person xmlns:p="urn:people" id="1"><p:firstName>Alice</p:firstName></p:person>';
    const result = createXmlCollection(xml, '', 'person', 'persons');
    const doc = parseTransformXml(result.xml);
    assertEqual(doc.documentElement.localName, 'persons', false, false);
    assertEqual(doc.documentElement.namespaceURI, 'urn:people', false, false);
    assertLength(doc.documentElement.children, 1, false);
    assertEqual(doc.documentElement.firstElementChild?.getAttribute('id'), '1', false, false);
    assertEqual(doc.documentElement.firstElementChild?.textContent, 'Alice', false, false);
    assertEqual(result.schema, '', false, false);
    assertEqual(createXmlCollection('<person/>', '', 'person', 'persons').xml, '<persons><person/></persons>', false, false);
  });

  it('reuses a global record via a repeatable reference and retains all existing schema definitions', () => {
    const schema = '<s:schema xmlns:s="http://www.w3.org/2001/XMLSchema" targetNamespace="urn:people" elementFormDefault="qualified"><s:import namespace="urn:other" schemaLocation="other.xsd"/><s:element name="person"><s:complexType><s:sequence><s:element name="firstName" type="s:string"/></s:sequence></s:complexType></s:element><s:element name="employee" type="s:string"/></s:schema>';
    const result = createXmlCollection('<person xmlns="urn:people"><firstName>A</firstName></person>', schema, 'person', 'persons');
    const doc = parseTransformXml(result.schema);
    const globals = Array.from(doc.documentElement.children);
    assertEqual(globals.map(e => e.getAttribute('name')), [null, 'person', 'employee', 'persons'], true, false);
    assertEqual(globals[0].getAttribute('schemaLocation'), 'other.xsd', false, false);
    assertLength(globals[1].getElementsByTagNameNS(XSD, 'complexType'), 1, false);
    const ref = globals[3].getElementsByTagNameNS(XSD, 'element')[0];
    assertEqual(ref.getAttribute('ref'), 'record:person', false, false);
    assertEqual(ref.lookupNamespaceURI('record'), 'urn:people', false, false);
    assertEqual(ref.getAttribute('minOccurs'), '0', false, false);
    assertEqual(ref.getAttribute('maxOccurs'), 'unbounded', false, false);
    assertEqual(parseTransformXml(result.xml).documentElement.namespaceURI, 'urn:people', false, false);
  });

  it('supports schema-only collections and no-target-namespace schemas with a default XSD namespace', () => {
    const schema = '<schema xmlns="http://www.w3.org/2001/XMLSchema"><element name="person" type="string"/></schema>';
    const result = createXmlCollection('', schema, 'person', 'persons');
    assertEqual(result.xml, '', false, false);
    const doc = parseTransformXml(result.schema);
    const local = Array.from(doc.getElementsByTagNameNS(XSD, 'element'))
      .find(e => e.getAttribute('name') === 'person' && e.getAttribute('maxOccurs') === 'unbounded')!;
    assertEqual(local.getAttribute('minOccurs'), '0', false, false);
    assertEqual(local.getAttribute('type'), 'string', false, false);
  });

  each(it, ['', '9persons', 'two words', 'p:persons', '<persons>'])('rejects invalid collection name %s', name => {
    assertThrows(() => createXmlCollection('<person/>', '', 'person', name), undefined, false);
  });

  it('rejects collisions, mismatched samples, abstract roots and invalid documents', () => {
    const schema = '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" targetNamespace="urn:p"><xs:element name="person"/><xs:element name="persons"/><xs:element name="abstract" abstract="true"/></xs:schema>';
    assertThrows(() => createXmlCollection('', schema, 'person', 'persons'), 'already uses', false);
    assertThrows(() => createXmlCollection('', schema, 'abstract', 'items'), 'concrete global', false);
    assertThrows(() => createXmlCollection('<person/>', schema, 'person', 'items'), 'namespace', false);
    assertThrows(() => createXmlCollection('<employee/>', '', 'person', 'items'), 'root', false);
    assertThrows(() => createXmlCollection('<person/>', '', 'person', 'person'), 'different', false);
    assertThrows(() => createXmlCollection('', '', 'person', 'persons'), 'Provide XML', false);
    assertThrows(() => createXmlCollection('<broken>', '', 'person', 'persons'), 'Invalid XML', false);
  });
});
