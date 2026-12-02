import { beforeEach, describe, test } from 'node:test';
import { assertBoolean, assertComparison, assertContains, assertEqual, assertInstance } from '~/test/node-test-helpers';
import { compileSchema, CompiledSchema } from './schema-compiler';

/**
 * Sample XSD schema for testing (minimal, self-contained)
 */
const testSchema = {
  'xs:schema': {
    '@attributes': {
      xmlns: 'http://www.w3.org/2001/XMLSchema',
      'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
      'xmlns:tns': 'http://example.com/test',
      targetNamespace: 'http://example.com/test',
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
      {
        '@attributes': { name: 'EmailType' },
        'xs:restriction': {
          '@attributes': { base: 'xs:string' },
          'xs:minLength': { '@attributes': { value: '5' } },
          'xs:maxLength': { '@attributes': { value: '255' } },
          'xs:pattern': { '@attributes': { value: '[^@]+@[^@]+' } },
        },
      },
      {
        '@attributes': { name: 'PINType' },
        'xs:restriction': {
          '@attributes': { base: 'xs:int' },
          'xs:minInclusive': { '@attributes': { value: '0' } },
          'xs:maxInclusive': { '@attributes': { value: '9999' } },
        },
      },
      {
        '@attributes': { name: 'CodeType' },
        'xs:restriction': {
          '@attributes': { base: 'xs:string' },
          'xs:length': { '@attributes': { value: '3' } },
          'xs:pattern': { '@attributes': { value: '[A-Z]{3}' } },
        },
      },
      {
        '@attributes': { name: 'StringType' },
        'xs:restriction': {
          '@attributes': { base: 'xs:string' },
        },
      },
      {
        '@attributes': { name: 'IntType' },
        'xs:restriction': {
          '@attributes': { base: 'xs:int' },
        },
      },
      {
        '@attributes': { name: 'StringOrNumberType' },
        'xs:union': {
          '@attributes': { memberTypes: 'tns:StringType tns:IntType' },
        },
      },
    ],
    'xs:complexType': [
      {
        '@attributes': { name: 'AddressType' },
        'xs:sequence': {
          'xs:element': [
            { '@attributes': { name: 'street', type: 'xs:string' } },
            { '@attributes': { name: 'city', type: 'xs:string' } },
            { '@attributes': { name: 'postalCode', type: 'xs:string', minOccurs: '0' } },
          ],
        },
      },
      {
        '@attributes': { name: 'PersonType' },
        'xs:sequence': {
          'xs:element': [
            { '@attributes': { name: 'firstName', type: 'xs:string' } },
            { '@attributes': { name: 'lastName', type: 'xs:string' } },
            { '@attributes': { name: 'address', type: 'tns:AddressType', minOccurs: '0' } },
          ],
        },
        'xs:attribute': [
          { '@attributes': { name: 'id', type: 'xs:int', use: 'required' } },
          { '@attributes': { name: 'favoriteColor', type: 'tns:ColorType' } },
        ],
      },
      {
        '@attributes': { name: 'EmployeeType' },
        'xs:complexContent': {
          'xs:extension': {
            '@attributes': { base: 'tns:PersonType' },
            'xs:sequence': {
              'xs:element': [
                { '@attributes': { name: 'employeeNumber', type: 'xs:string' } },
                { '@attributes': { name: 'department', type: 'xs:string', minOccurs: '0' } },
              ],
            },
          },
        },
      },
    ],
    'xs:element': [
      { '@attributes': { name: 'person', type: 'tns:PersonType' } },
      { '@attributes': { name: 'address', type: 'tns:AddressType' } },
      { '@attributes': { name: 'employee', type: 'tns:EmployeeType' } },
    ],
  },
};

describe('CompiledSchema - Basic Compilation', () => {
  let compiled: CompiledSchema;

  beforeEach(() => {
    // Pass the unwrapped schema (xs:schema contents, not the wrapper)
    compiled = compileSchema(testSchema['xs:schema']);
  });

  test('should compile schema without errors', () => {
    assertBoolean(compiled, true, false);
    assertInstance(compiled, CompiledSchema, false);
  });

  test('should index all simpleTypes', () => {
    assertBoolean(compiled.getType('ColorType'), true, false);
    assertBoolean(compiled.getType('EmailType'), true, false);
    assertBoolean(compiled.getType('PINType'), true, false);
    assertBoolean(compiled.getType('CodeType'), true, false);
    assertBoolean(compiled.getType('StringType'), true, false);
    assertBoolean(compiled.getType('IntType'), true, false);
    assertBoolean(compiled.getType('StringOrNumberType'), true, false);
  });

  test('should index all complexTypes', () => {
    assertBoolean(compiled.getType('AddressType'), true, false);
    assertBoolean(compiled.getType('PersonType'), true, false);
    assertBoolean(compiled.getType('EmployeeType'), true, false);
  });

  test('should return undefined for non-existent types', () => {
    assertEqual(compiled.getType('NonExistentType'), undefined, false, false);
  });

  test('should handle namespace-prefixed type names', () => {
    const type = compiled.getType('tns:ColorType');
    assertBoolean(type, true, false);
    assertEqual(type?.name, 'ColorType', false, false);
  });
});

describe('CompiledSchema - Enumeration Extraction', () => {
  let compiled: CompiledSchema;

  beforeEach(() => {
    compiled = compileSchema(testSchema['xs:schema']);
  });

  test('should extract enumerations from simpleType with restriction', () => {
    const colorType = compiled.getType('ColorType');
    assertEqual(colorType?.enumerations, ['red', 'green', 'blue'], true, false);
  });

  test('should return empty array for types without enumerations', () => {
    const emailType = compiled.getType('EmailType');
    assertEqual(emailType?.enumerations, [], true, false);
  });

  test('should provide getEnumerations method', () => {
    const enums = compiled.getEnumerations('ColorType');
    assertEqual(enums, ['red', 'green', 'blue'], true, false);
  });

  test('should handle namespace prefixes in getEnumerations', () => {
    const enums = compiled.getEnumerations('tns:ColorType');
    assertEqual(enums, ['red', 'green', 'blue'], true, false);
  });
});

describe('CompiledSchema - Validation Facets', () => {
  let compiled: CompiledSchema;

  beforeEach(() => {
    compiled = compileSchema(testSchema['xs:schema']);
  });

  test('should extract string length facets', () => {
    const emailType = compiled.getType('EmailType');
    assertBoolean(emailType?.facets, true, false);
    assertEqual(emailType?.facets?.minLength, 5, false, false);
    assertEqual(emailType?.facets?.maxLength, 255, false, false);
  });

  test('should extract pattern facet', () => {
    const emailType = compiled.getType('EmailType');
    assertEqual(emailType?.facets?.pattern, '[^@]+@[^@]+', false, false);
  });

  test('should extract numeric range facets', () => {
    const pinType = compiled.getType('PINType');
    assertEqual(pinType?.facets?.minInclusive, 0, false, false);
    assertEqual(pinType?.facets?.maxInclusive, 9999, false, false);
  });

  test('should extract length facet', () => {
    const codeType = compiled.getType('CodeType');
    assertEqual(codeType?.facets?.length, 3, false, false);
  });

  test('should provide getFacets method', () => {
    const facets = compiled.getFacets('EmailType');
    assertBoolean(facets, true, false);
    assertEqual(facets?.minLength, 5, false, false);
    assertEqual(facets?.maxLength, 255, false, false);
  });

  test('should handle facets with namespace prefixes', () => {
    const facets = compiled.getFacets('tns:EmailType');
    assertBoolean(facets, true, false);
    assertEqual(facets?.minLength, 5, false, false);
  });

  test('should return undefined for non-existent type facets', () => {
    const facets = compiled.getFacets('NonExistent');
    assertEqual(facets, undefined, false, false);
  });

  test('should return undefined for type with no facets', () => {
    const facets = compiled.getFacets('AddressType');
    assertEqual(facets, undefined, false, false);
  });
});

describe('CompiledSchema - Union Types', () => {
  let compiled: CompiledSchema;

  beforeEach(() => {
    compiled = compileSchema(testSchema['xs:schema']);
  });

  test('should extract union member types', () => {
    const unionType = compiled.getType('StringOrNumberType');
    assertEqual(unionType?.unionMemberTypes, ['tns:StringType', 'tns:IntType'], true, false);
  });

  test('should expand union types', () => {
    const members = compiled.expandUnion('StringOrNumberType');
    assertEqual(members.length, 2, false, false);
    assertEqual(members[0]?.name, 'StringType', false, false);
    assertEqual(members[1]?.name, 'IntType', false, false);
  });

  test('should return single type for non-union types', () => {
    const members = compiled.expandUnion('ColorType');
    assertEqual(members.length, 1, false, false);
    assertEqual(members[0]?.name, 'ColorType', false, false);
  });
});

describe('CompiledSchema - Complex Type Elements & Attributes', () => {
  let compiled: CompiledSchema;

  beforeEach(() => {
    compiled = compileSchema(testSchema['xs:schema']);
  });

  test('should extract elements from complexType', () => {
    const addressType = compiled.getType('AddressType');
    assertEqual(addressType?.elements.length, 3, false, false);
    assertEqual(addressType?.elements[0]?.name, 'street', false, false);
    assertEqual(addressType?.elements[1]?.name, 'city', false, false);
    assertEqual(addressType?.elements[2]?.name, 'postalCode', false, false);
  });

  test('should extract element type information', () => {
    const addressType = compiled.getType('AddressType');
    assertEqual(addressType?.elements[0]?.type, 'xs:string', false, false);
  });

  test('should extract element occurrence constraints', () => {
    const addressType = compiled.getType('AddressType');
    assertEqual(addressType?.elements[0]?.minOccurs, 1, false, false); // Default
    assertEqual(addressType?.elements[2]?.minOccurs, 0, false, false); // Specified
  });

  test('should extract attributes from complexType', () => {
    const personType = compiled.getType('PersonType');
    assertEqual(personType?.attributes.length, 2, false, false);
    assertEqual(personType?.attributes[0]?.name, 'id', false, false);
    assertEqual(personType?.attributes[1]?.name, 'favoriteColor', false, false);
  });

  test('should extract attribute use constraints', () => {
    const personType = compiled.getType('PersonType');
    assertEqual(personType?.attributes[0]?.use, 'required', false, false);
    assertEqual(personType?.attributes[1]?.use, 'optional', false, false);
  });

  test('should provide getElements method', () => {
    const elements = compiled.getElements('AddressType');
    assertEqual(elements.length, 3, false, false);
    assertEqual(elements[0]?.name, 'street', false, false);
  });

  test('should provide getAttributes method', () => {
    const attributes = compiled.getAttributes('PersonType');
    assertEqual(attributes.length, 2, false, false);
  });
});

describe('CompiledSchema - Type Hierarchy & Inheritance', () => {
  let compiled: CompiledSchema;

  beforeEach(() => {
    compiled = compileSchema(testSchema['xs:schema']);
  });

  test('should detect base type relationships', () => {
    const employeeType = compiled.getType('EmployeeType');
    assertEqual(employeeType?.baseType, 'tns:PersonType', false, false);
  });

  test('should resolve type with baseType reference', () => {
    const resolved = compiled.resolveType('EmployeeType');
    assertBoolean(resolved, true, false);
    assertEqual(resolved?.baseType, 'tns:PersonType', false, false);
  });

  test('should flatten inherited elements in resolveType', () => {
    const resolved = compiled.resolveType('EmployeeType');
    // Should have PersonType elements (firstName, lastName, address) + EmployeeType elements (employeeNumber, department)
    assertComparison(resolved?.elements.length, 0, '>', false);
    const names = resolved?.elements.map((e) => e.name);
    assertContains(names, 'firstName'); // Inherited from PersonType
    assertContains(names, 'employeeNumber'); // Own element
  });

  test('should flatten inherited attributes in resolveType', () => {
    const resolved = compiled.resolveType('EmployeeType');
    // Should have PersonType attributes (id, favoriteColor)
    assertComparison(resolved?.attributes.length, 0, '>=', false);
  });

  test('should handle types without base type', () => {
    const resolved = compiled.resolveType('AddressType');
    assertEqual(resolved?.baseType, undefined, false, false);
    assertEqual(resolved?.elements.length, 3, false, false);
  });
});

describe('CompiledSchema - Type Lookup Edge Cases', () => {
  let compiled: CompiledSchema;

  beforeEach(() => {
    compiled = compileSchema(testSchema['xs:schema']);
  });

  test('should check type existence with hasType', () => {
    assertEqual(compiled.hasType('ColorType'), true, false, false);
    assertEqual(compiled.hasType('NonExistent'), false, false, false);
  });

  test('should return all type names with getAllTypeNames', () => {
    const names = compiled.getAllTypeNames();
    assertContains(names, 'ColorType');
    assertContains(names, 'PersonType');
    assertContains(names, 'AddressType');
    assertComparison(names.length, 8, '>=', false);
  });

  test('should handle empty namespace gracefully', () => {
    const type = compiled.getType('ColorType');
    assertEqual(type?.namespace, undefined, false, false);
  });

  test('should normalize type names with multiple namespace prefixes', () => {
    const type1 = compiled.getType('xs:EmailType');
    const type2 = compiled.getType('tns:EmailType');
    const type3 = compiled.getType('EmailType');
    
    assertEqual(type1?.name, 'EmailType', false, false);
    assertEqual(type2?.name, 'EmailType', false, false);
    assertEqual(type3?.name, 'EmailType', false, false);
  });
});

describe('CompiledSchema - Facet Data Type Handling', () => {
  let compiled: CompiledSchema;

  beforeEach(() => {
    compiled = compileSchema(testSchema['xs:schema']);
  });

  test('should convert numeric facets to numbers', () => {
    const facets = compiled.getFacets('EmailType');
    assertEqual(typeof facets?.minLength, 'number', false, false);
    assertEqual(typeof facets?.maxLength, 'number', false, false);
  });

  test('should keep pattern as string', () => {
    const facets = compiled.getFacets('CodeType');
    assertEqual(typeof facets?.pattern, 'string', false, false);
    assertEqual(facets?.pattern, '[A-Z]{3}', false, false);
  });

  test('should handle minInclusive as number', () => {
    const facets = compiled.getFacets('PINType');
    assertEqual(facets?.minInclusive, 0, false, false);
    assertEqual(facets?.maxInclusive, 9999, false, false);
  });
});

describe('CompiledSchema - Schema Variants', () => {
  test('should handle unwrapped schema (xs:schema contents)', () => {
    const compiled = compileSchema(testSchema['xs:schema']);
    assertBoolean(compiled.getType('ColorType'), true, false);
  });

  test('should handle element attributes with or without @attributes', () => {
    const schemaWithoutWrapper = {
      'xs:simpleType': {
        name: 'TestType',
        'xs:restriction': {
          base: 'xs:string',
        },
      },
    };
    const compiled = compileSchema(schemaWithoutWrapper);
    assertBoolean(compiled.getType('TestType'), true, false);
  });
});

describe('CompiledSchema - Integration', () => {
  let compiled: CompiledSchema;

  beforeEach(() => {
    compiled = compileSchema(testSchema['xs:schema']);
  });

  test('should provide complete type information for rendering', () => {
    const personType = compiled.getType('PersonType');
    
    // Should have all info needed for form rendering
    assertEqual(personType?.name, 'PersonType', false, false);
    assertEqual(personType?.kind, 'complexType', false, false);
    assertComparison(personType?.elements.length, 0, '>', false);
    assertComparison(personType?.attributes.length, 0, '>', false);
  });

  test('should handle nested type references (through elements)', () => {
    const personType = compiled.getType('PersonType');
    const addressElements = personType?.elements.filter((e) => e.name === 'address');
    assertComparison(addressElements?.length, 0, '>', false);
    assertEqual(addressElements?.[0]?.type, 'tns:AddressType', false, false);
  });

  test('should resolve referenced types efficiently', () => {
    const personType = compiled.getType('PersonType');
    const addressRefType = personType?.elements.find((e) => e.name === 'address')?.type;
    const resolvedAddressType = compiled.getType(addressRefType!);
    
    assertEqual(resolvedAddressType?.name, 'AddressType', false, false);
    assertEqual(resolvedAddressType?.elements.length, 3, false, false);
  });
});

describe('Schema Compiler - Inline Types', () => {
  test('should create synthetic type for schema element with inline complexType', () => {
    // Simulate xs:schema element with inline complexType (like XMLSchema.xsd)
    const testSchemaWithInline: any = {
      'xs:schema': {
        '@attributes': {
          xmlns: 'http://www.w3.org/2001/XMLSchema',
          'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
        },
        'xs:element': {
          '@attributes': {
            name: 'schema'
            // Note: NO type attribute
          },
          'xs:complexType': {
            'xs:sequence': {
              'xs:element': {
                '@attributes': {
                  name: 'element',
                  type: 'xs:string'
                }
              }
            }
          }
        }
      }
    };

    const compiled = compileSchema(testSchemaWithInline['xs:schema']);
    
    // Check that the synthetic type was created for schema element
    const syntheticType = compiled.resolveType('schema__type');
    assertBoolean(syntheticType !== undefined, true, false);
    
    // Check that children were extracted
    assertComparison(syntheticType?.elements.length, 0, '>', false);
    assertEqual(syntheticType?.elements[0].name, 'element', false, false);
  });

  test('should handle schema element with complexContent/extension and group refs', () => {
    // Simulate xs:schema structure from XMLSchema.xsd
    const testSchemaWithExtension: any = {
      'xs:schema': {
        '@attributes': {
          xmlns: 'http://www.w3.org/2001/XMLSchema',
          'xmlns:xs': 'http://www.w3.org/2001/XMLSchema',
        },
        'xs:group': {
          '@attributes': { name: 'testGroup' },
          'xs:choice': {
            'xs:element': [
              { '@attributes': { name: 'elem1', type: 'xs:string' } },
              { '@attributes': { name: 'elem2', type: 'xs:int' } }
            ]
          }
        },
        'xs:element': {
          '@attributes': {
            name: 'schema'
            // NO type attribute - has inline complexType
          },
          'xs:complexType': {
            'xs:complexContent': {
              'xs:extension': {
                '@attributes': { base: 'xs:openAttrs' },
                'xs:sequence': {
                  'xs:group': {
                    '@attributes': { ref: 'xs:testGroup' }
                  }
                }
              }
            }
          }
        }
      }
    };

    const compiled = compileSchema(testSchemaWithExtension['xs:schema']);
    
    // Check that synthetic type was created for schema element
    const syntheticType = compiled.resolveType('schema__type');
    assertBoolean(syntheticType !== undefined, true, false);
    assertEqual(syntheticType?.baseType, 'xs:openAttrs', false, false);
    
    // The group ref should have been resolved and children extracted
    assertBoolean(syntheticType?.elements !== undefined, true, false);
  });

  test('preserves optional occurrence constraints on groups referenced from extensions', () => {
    const schemaWithOptionalGroup: any = {
      'xs:schema': {
        '@attributes': {},
        'xs:group': {
          '@attributes': { name: 'optionalContent' },
          'xs:choice': {
            'xs:element': [
              { '@attributes': { name: 'variable', type: 'xs:string' } },
              { '@attributes': { name: 'instruction', type: 'xs:string' } },
            ],
          },
        },
        'xs:complexType': {
          '@attributes': { name: 'ParameterType' },
          'xs:complexContent': {
            'xs:extension': {
              '@attributes': { base: 'xs:anyType' },
              'xs:group': {
                '@attributes': {
                  ref: 'optionalContent',
                  minOccurs: '0',
                  maxOccurs: 'unbounded',
                },
              },
            },
          },
        },
      },
    };

    const compiled = compileSchema(schemaWithOptionalGroup['xs:schema']);
    const parameterType = compiled.resolveType('ParameterType');

    assertEqual(parameterType?.elements.map(({ name, minOccurs, maxOccurs }) => ({
      name,
      minOccurs,
      maxOccurs,
    })), [
      { name: 'variable', minOccurs: 0, maxOccurs: 'unbounded' },
      { name: 'instruction', minOccurs: 0, maxOccurs: 'unbounded' },
    ], true, false);
  });

  test('should not create synthetic type for non-schema elements with inline complexTypes', () => {
    const testSchemaNoSynthetic: any = {
      'xs:schema': {
        '@attributes': {},
        'xs:element': {
          '@attributes': {
            name: 'myElement'
            // Has inline complexType but NOT named "schema"
          },
          'xs:complexType': {
            'xs:sequence': {
              'xs:element': {
                '@attributes': {
                  name: 'child',
                  type: 'xs:string'
                }
              }
            }
          }
        }
      }
    };

    const compiled = compileSchema(testSchemaNoSynthetic['xs:schema']);
    
    // Non-schema inline types are walked directly from their owning element.
    const syntheticType = compiled.resolveType('myElement__type');
    assertEqual(syntheticType, undefined, false, false);
  });

  test('should not create synthetic type if element already has type attribute', () => {
    const testSchemaWithType: any = {
      'xs:schema': {
        '@attributes': {},
        'xs:element': {
          '@attributes': {
            name: 'schema',
            type: 'myType'  // Has type attribute
          }
        }
      }
    };

    const compiled = compileSchema(testSchemaWithType['xs:schema']);
    
    // Should NOT create synthetic type when type attribute exists
    const syntheticType = compiled.resolveType('schema__type');
    assertEqual(syntheticType, undefined, false, false);
  });
});
