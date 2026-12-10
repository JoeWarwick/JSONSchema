import { before as beforeAll, describe, test } from 'node:test';
import { assertBoolean, assertComparison, assertContains, assertEqual } from '~/test/node-test-helpers';
import { compileSchema, CompiledSchema } from './schema-compiler';

describe('SchemaCompiler: Choice Compositors and Enumerations', () => {
  let compiled: CompiledSchema;
  
  beforeAll(() => {
    // Schema with choice compositor and enumeration attribute
    const demoSchema = {
      'xs:schema': {
        '@attributes': {
          'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
          'xmlns:tns': 'http://example.com/demo',
          targetNamespace: 'http://example.com/demo',
        },
        'xs:simpleType': [
          {
            '@attributes': { name: 'ColorType' },
            'xs:restriction': {
              '@attributes': { base: 'xs:string' },
              'xs:enumeration': [
                { '@attributes': { value: 'red' } },
                { '@attributes': { value: 'green' } },
                { '@attributes': { value: 'blue' } },
              ],
            },
          },
        ],
        'xs:complexType': [
          {
            '@attributes': { name: 'AddressType' },
            'xs:all': {
              'xs:element': [
                { '@attributes': { name: 'street', type: 'xs:string' } },
                { '@attributes': { name: 'city', type: 'xs:string' } },
              ],
            },
          },
          {
            '@attributes': { name: 'PersonType' },
            'xs:sequence': {
              'xs:element': [
                { '@attributes': { name: 'firstName', type: 'xs:string' } },
                { '@attributes': { name: 'lastName', type: 'xs:string' } },
                { '@attributes': { name: 'birthDate', type: 'xs:date', minOccurs: '0' } },
                { '@attributes': { name: 'address', type: 'tns:AddressType' } },
              ],
              'xs:choice': {
                '@attributes': { minOccurs: '0' },
                'xs:element': [
                  { '@attributes': { name: 'homeEmail', type: 'xs:string' } },
                  { '@attributes': { name: 'workEmail', type: 'xs:string' } },
                ],
              },
            },
            'xs:attribute': [
              { '@attributes': { name: 'id', type: 'xs:int', use: 'required' } },
              { '@attributes': { name: 'active', type: 'xs:boolean', default: 'true' } },
              { '@attributes': { name: 'favoriteColor', type: 'tns:ColorType' } },
            ],
          },
        ],
        'xs:element': [
          { '@attributes': { name: 'person', type: 'tns:PersonType' } },
        ],
      },
    };
    
    compiled = compileSchema(demoSchema['xs:schema']);
  });
  
  test('PersonType should be indexed in compiled schema', () => {
    const personType = compiled.getType('PersonType');
    assertBoolean(personType !== undefined, true, false);
    assertEqual(personType?.name, 'PersonType', false, false);
    assertEqual(personType?.kind, 'complexType', false, false);
  });
  
  test('PersonType should have correct attributes including favoriteColor', () => {
    const personType = compiled.getType('PersonType');
    assertBoolean(personType?.attributes !== undefined, true, false);
    assertComparison(personType?.attributes.length, 0, '>', false);
    
    const fcAttr = personType?.attributes.find(a => a.name === 'favoriteColor');
    assertBoolean(fcAttr !== undefined, true, false);
    assertEqual(fcAttr?.type, 'tns:ColorType', false, false);
    
    console.log('PersonType attributes:', personType?.attributes.map(a => ({
      name: a.name,
      type: a.type,
      use: a.use,
    })));
  });
  
  test('ColorType should be indexed with enumerations', () => {
    const colorType = compiled.getType('ColorType');
    assertBoolean(colorType !== undefined, true, false);
    assertEqual(colorType?.kind, 'simpleType', false, false);
    assertBoolean(colorType?.enumerations !== undefined, true, false);
    assertEqual(colorType?.enumerations?.length, 3, false, false);
    assertEqual(colorType?.enumerations, ['red', 'green', 'blue'], true, false);
    
    console.log('ColorType:', colorType);
  });
  
  test('getEnumerations("ColorType") should return color values', () => {
    const enums = compiled.getEnumerations('ColorType');
    assertBoolean(enums !== undefined, true, false);
    assertEqual(enums.length, 3, false, false);
    assertEqual(enums, ['red', 'green', 'blue'], true, false);
  });
  
  test('getEnumerations("tns:ColorType") should also work with namespace prefix', () => {
    const enums = compiled.getEnumerations('tns:ColorType');
    assertBoolean(enums !== undefined, true, false);
    assertEqual(enums.length, 3, false, false);
    assertEqual(enums, ['red', 'green', 'blue'], true, false);
  });
  
  test('PersonType should have choice compositor elements', () => {
    const personType = compiled.getType('PersonType');
    assertBoolean(personType?.elements !== undefined, true, false);
    
    // Log all elements
    console.log('PersonType elements:', personType?.elements.map(e => ({
      name: e.name,
      type: e.type,
      compositorType: e.compositorType,
      minOccurs: e.minOccurs,
      maxOccurs: e.maxOccurs,
    })));
    
    // Check for homeEmail and workEmail with choice compositor
    const homeEmail = personType?.elements.find(e => e.name === 'homeEmail');
    const workEmail = personType?.elements.find(e => e.name === 'workEmail');
    
    assertBoolean(homeEmail !== undefined, true, false);
    assertBoolean(workEmail !== undefined, true, false);
    assertEqual(homeEmail?.compositorType, 'choice', false, false);
    assertEqual(workEmail?.compositorType, 'choice', false, false);
  });
  
  test('favoriteColor attribute should resolve to ColorType with enumerations', () => {
    const personType = compiled.getType('PersonType');
    const fcAttr = personType?.attributes.find(a => a.name === 'favoriteColor');
    
    assertEqual(fcAttr?.type, 'tns:ColorType', false, false);
    
    // Resolve the type and get enumerations
    const colorType = compiled.getType(fcAttr!.type!);
    const enums = compiled.getEnumerations(fcAttr!.type!);
    
    console.log('favoriteColor attribute type resolution:', {
      attrType: fcAttr?.type,
      resolvedType: colorType?.name,
      enumerations: enums,
    });
    
    assertBoolean(colorType !== undefined, true, false);
    assertEqual(colorType?.enumerations, ['red', 'green', 'blue'], true, false);
    assertEqual(enums, ['red', 'green', 'blue'], true, false);
  });
  
  test('All elements in PersonType should be properly compiled', () => {
    const personType = compiled.getType('PersonType');
    
    assertComparison(personType?.elements.length, 5, '>=', false);
    
    const elementNames = personType?.elements.map(e => e.name);
    console.log('All PersonType element names:', elementNames);
    
    assertContains(elementNames, 'firstName');
    assertContains(elementNames, 'lastName');
    assertContains(elementNames, 'homeEmail');
    assertContains(elementNames, 'workEmail');
    assertContains(elementNames, 'address');
  });
  
  test('resolveType should return flattened PersonType with all inherited info', () => {
    const personType = compiled.resolveType('PersonType');
    
    console.log('Resolved PersonType:', {
      name: personType?.name,
      elementCount: personType?.elements.length,
      attributeCount: personType?.attributes.length,
      compositorType: personType?.compositorType,
      elements: personType?.elements.map(e => ({
        name: e.name,
        compositorType: e.compositorType,
      })),
    });
    
    assertBoolean(personType?.elements !== undefined, true, false);
    assertBoolean(personType?.attributes !== undefined, true, false);
    assertEqual(personType?.attributes?.some(a => a.name === 'favoriteColor'), true, false, false);
  });
});
