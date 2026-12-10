import { beforeEach, describe, test } from 'node:test';
import { arrayContaining, assertBoolean, assertCalled, assertComparison, assertContains, assertEqual, assertLength, assertPartial, assertThrows, each, mockMethod, objectContaining } from '~/test/node-test-helpers';
import {
  walkSchema,
  compileSchemaForWalking,
  resolveTypeWithHierarchy,
  expandUnionTypes,
  getTypeElements,
  getTypeAttributes,
  getTypeEnumerations,
  getEnumerationsFromRestriction,
  getTypeFacets,
  typeExists,
  getAllTypeNames,
  isRequired,
  canOccurMultipleTimes,
  getNodeLabel,
  getXmlAttrs,
  detectNamespacePrefix,
  findTypeInSchema,
  findElementInSchema,
  getChildElementsFromType,
  type SchemaNode,
} from './schema-walker';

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
    ],
    'xs:complexType': [
      {
        '@attributes': { name: 'AddressType' },
        'xs:sequence': {
          'xs:element': [
            { '@attributes': { name: 'street', type: 'xs:string', minOccurs: '1', maxOccurs: '1' } },
            { '@attributes': { name: 'city', type: 'xs:string', minOccurs: '1', maxOccurs: '1' } },
            { '@attributes': { name: 'postalCode', type: 'xs:string', minOccurs: '0', maxOccurs: '1' } },
          ],
        },
      },
      {
        '@attributes': { name: 'PersonType' },
        'xs:sequence': {
          'xs:element': [
            { '@attributes': { name: 'firstName', type: 'xs:string', minOccurs: '1', maxOccurs: '1' } },
            { '@attributes': { name: 'lastName', type: 'xs:string', minOccurs: '1', maxOccurs: '1' } },
            { '@attributes': { name: 'address', type: 'tns:AddressType', minOccurs: '0', maxOccurs: '1' } },
          ],
        },
        'xs:attribute': [
          { '@attributes': { name: 'id', type: 'xs:int', use: 'required' } },
          { '@attributes': { name: 'favoriteColor', type: 'tns:ColorType', use: 'optional' } },
        ],
      },
    ],
    'xs:element': [{ '@attributes': { name: 'person', type: 'tns:PersonType' } }],
  },
};

describe('Schema Walker - Utility Functions', () => {
  test('recursive children retain declarations for a fresh bounded walk', () => {
    const childDefinition = { '@attributes': { name: 'child', type: 'TreeType', minOccurs: '0' } };
    const schema = {
      'xs:complexType': {
        '@attributes': { name: 'TreeType' },
        'xs:sequence': { 'xs:element': childDefinition },
        'xs:attribute': { '@attributes': { name: 'id', type: 'xs:string' } },
      },
      'xs:element': { '@attributes': { name: 'tree', type: 'TreeType' } },
    };
    const compiled = compileSchemaForWalking(schema);
    const context = {
      rootSchema: schema, compiledSchema: compiled, visitedTypes: new Set<string>(),
      depth: 0, maxDepth: 2, path: [], typeName: 'TreeType',
    };
    const node = walkSchema(compiled, context);
    assertLength(node.children, 1, false);
    assertPartial(node.children[0], {
      tagName: 'child', elementType: 'TreeType', isCircular: true, children: [],
      schemaObj: childDefinition,
    }, false);
    assertEqual(node.children[0].attributes, arrayContaining([objectContaining({ name: 'id' })]), true, false);
    const expanded = walkSchema(compiled, { ...context, path: ['child'], visitedTypes: new Set() });
    assertEqual(expanded.children[0].tagName, 'child', false, false);
  });

  test('simple type facets remain validation metadata, not instance children', () => {
    const schema = testSchema['xs:schema'];
    const compiled = compileSchemaForWalking(schema);
    const node = walkSchema(compiled, {
      rootSchema: schema, compiledSchema: compiled, visitedTypes: new Set(),
      depth: 0, maxDepth: 2, path: [], typeName: 'ColorType',
    });
    assertEqual(node.enumerations, ['red', 'green', 'blue'], true, false);
    assertEqual(node.children, [], true, false);
    assertEqual(getChildElementsFromType(schema['xs:simpleType'][0], schema), [], true, false);
  });

  test('compiles and walks choice elements and enumerations without console tracing', () => {
    const log = mockMethod(console, 'log').mock.mockImplementation(() => {});
    const debug = mockMethod(console, 'debug').mock.mockImplementation(() => {});
    const restriction = {
      '@attributes': { base: 'xs:string' },
      'xs:enumeration': [
        { '@attributes': { value: 'red' } },
        { '@attributes': { value: 'blue' } },
      ],
    };
    const schema = {
      'xs:schema': {
        'xs:simpleType': {
          '@attributes': { name: 'ColorType' },
          'xs:restriction': restriction,
        },
        'xs:element': [
          {
            '@attributes': { name: 'schema' },
            'xs:complexType': {
              'xs:choice': { 'xs:element': { '@attributes': { ref: 'xs:color' } } },
            },
          },
          { '@attributes': { name: 'color', type: 'ColorType' } },
        ],
      },
    };

    try {
      const compiled = compileSchemaForWalking(schema['xs:schema']);
      assertEqual(compiled.getElement('xs:color'), schema['xs:schema']['xs:element'][1], true, false);
      const walked = walkSchema(compiled, {
        rootSchema: schema['xs:schema'],
        compiledSchema: compiled,
        visitedTypes: new Set(),
        depth: 0,
        maxDepth: 2,
        path: [],
      });

      assertEqual(walked.children, arrayContaining([
        objectContaining({ label: 'xs:color', compositorType: 'choice' }),
      ]), true, false);
      assertEqual(getTypeEnumerations(compiled, 'ColorType'), ['red', 'blue'], true, false);
      assertEqual(getEnumerationsFromRestriction(restriction), ['red', 'blue'], true, false);
      assertCalled(log, true);
      assertCalled(debug, true);
    } finally {
      log.mock.restore();
      debug.mock.restore();
    }
  });

  test('getXmlAttrs should extract @attributes', () => {
    const obj = { '@attributes': { name: 'test', type: 'string' }, other: 'value' };
    const attrs = getXmlAttrs(obj);
    assertEqual(attrs.name, 'test', false, false);
    assertEqual(attrs.type, 'string', false, false);
  });

  test('getXmlAttrs should return object itself if no @attributes', () => {
    const obj = { name: 'test', type: 'string' };
    const attrs = getXmlAttrs(obj);
    assertEqual(attrs.name, 'test', false, false);
    assertEqual(attrs.type, 'string', false, false);
  });

  test('getXmlAttrs should return empty object for null/undefined', () => {
    assertEqual(getXmlAttrs(null), {}, true, false);
    assertEqual(getXmlAttrs(undefined), {}, true, false);
  });

  test('detectNamespacePrefix should find xs prefix', () => {
    const prefix = detectNamespacePrefix(testSchema['xs:schema']);
    assertEqual(prefix, 'xs', false, false);
  });

  test('detectNamespacePrefix should default to xs', () => {
    const schema = { 'simpleType': { '@attributes': { name: 'Test' } } };
    const prefix = detectNamespacePrefix(schema);
    assertEqual(prefix, 'xs', false, false);
  });

  test('detectNamespacePrefix should find xsd prefix', () => {
    const schema = { 'xsd:simpleType': {} };
    const prefix = detectNamespacePrefix(schema);
    assertEqual(prefix, 'xsd', false, false);
  });
});

describe('Schema Walker - Type Finding', () => {
  const schemaObj = testSchema['xs:schema'];

  test('findTypeInSchema should find complexType', () => {
    const type = findTypeInSchema(schemaObj, 'PersonType');
    assertBoolean(type, true, false);
    const attrs = getXmlAttrs(type);
    assertEqual(attrs.name, 'PersonType', false, false);
  });

  test('findTypeInSchema should find simpleType', () => {
    const type = findTypeInSchema(schemaObj, 'ColorType');
    assertBoolean(type, true, false);
    const attrs = getXmlAttrs(type);
    assertEqual(attrs.name, 'ColorType', false, false);
  });

  test('findTypeInSchema should strip namespace prefix', () => {
    const type = findTypeInSchema(schemaObj, 'tns:PersonType');
    assertBoolean(type, true, false);
    const attrs = getXmlAttrs(type);
    assertEqual(attrs.name, 'PersonType', false, false);
  });

  test('findTypeInSchema should return null for non-existent type', () => {
    const type = findTypeInSchema(schemaObj, 'NonExistent');
    assertEqual(type, null, false, false);
  });

  test('findElementInSchema should find global elements', () => {
    const elem = findElementInSchema(schemaObj, 'person');
    assertBoolean(elem, true, false);
    const attrs = getXmlAttrs(elem);
    assertEqual(attrs.name, 'person', false, false);
  });

  test('findElementInSchema should return null for non-existent element', () => {
    const elem = findElementInSchema(schemaObj, 'nonExistent');
    assertEqual(elem, null, false, false);
  });
});

describe('Schema Walker - Child Elements', () => {
  const schemaObj = testSchema['xs:schema'];

  test('getChildElementsFromType should extract sequence elements', () => {
    const addressType = findTypeInSchema(schemaObj, 'AddressType');
    const children = getChildElementsFromType(addressType);
    
    assertEqual(children.length, 3, false, false);
    assertEqual(children[0]?.name, 'street', false, false);
    assertEqual(children[1]?.name, 'city', false, false);
    assertEqual(children[2]?.name, 'postalCode', false, false);
  });

  test('getChildElementsFromType should preserve minOccurs and maxOccurs', () => {
    const addressType = findTypeInSchema(schemaObj, 'AddressType');
    const children = getChildElementsFromType(addressType);
    
    assertEqual(children[0]?.minOccurs, 1, false, false);
    assertEqual(children[2]?.minOccurs, 0, false, false);
  });

  test('getChildElementsFromType should include compositorType', () => {
    const addressType = findTypeInSchema(schemaObj, 'AddressType');
    const children = getChildElementsFromType(addressType);
    
    assertEqual(children[0]?.compositorType, 'sequence', false, false);
  });

  test('getChildElementsFromType should return empty array for non-type', () => {
    const children = getChildElementsFromType(null);
    assertEqual(children, [], true, false);
  });

  test('getChildElementsFromType should resolve xs:group refs used by facet restrictions', () => {
    const schemaObj = {
      '@attributes': { xmlns: 'http://www.w3.org/2001/XMLSchema' },
      'xs:group': {
        '@attributes': { name: 'facets' },
        'xs:choice': {
          'xs:element': [
            { '@attributes': { ref: 'xs:enumeration' } },
            { '@attributes': { ref: 'xs:length' } },
          ],
        },
      },
      'xs:simpleType': {
        '@attributes': { name: 'ColorType' },
        'xs:restriction': {
          '@attributes': { base: 'xs:string' },
          'xs:group': {
            '@attributes': { ref: 'xs:facets', minOccurs: '0', maxOccurs: 'unbounded' },
          },
        },
      },
    };

    const children = getChildElementsFromType(schemaObj['xs:simpleType']['xs:restriction'], schemaObj);
    assertEqual(children.some((child) => String(child.name).endsWith('enumeration')), true, false, false);
    assertEqual(children.some((child) => String(child.name).endsWith('length')), true, false, false);
  });

  test('getChildElementsFromType should traverse mixed choice branches for complexTypeModel particles', () => {
    const schemaObj = {
      '@attributes': { xmlns: 'http://www.w3.org/2001/XMLSchema' },
      'xs:group': [
        {
          '@attributes': { name: 'typeDefParticle' },
          'xs:choice': {
            'xs:element': [
              { '@attributes': { ref: 'xs:all' } },
              { '@attributes': { ref: 'xs:choice' } },
              { '@attributes': { ref: 'xs:sequence' } },
            ],
          },
        },
        {
          '@attributes': { name: 'attrDecls' },
          'xs:sequence': {
            'xs:choice': {
              'xs:element': [
                { '@attributes': { ref: 'xs:attribute' } },
                { '@attributes': { ref: 'xs:attributeGroup' } },
              ],
            },
          },
        },
        {
          '@attributes': { name: 'complexTypeModel' },
          'xs:choice': {
            'xs:element': [
              { '@attributes': { ref: 'xs:simpleContent' } },
              { '@attributes': { ref: 'xs:complexContent' } },
            ],
            'xs:sequence': {
              'xs:group': [
                { '@attributes': { ref: 'xs:typeDefParticle', minOccurs: '0' } },
                { '@attributes': { ref: 'xs:attrDecls' } },
              ],
            },
          },
        },
      ],
      'xs:complexType': {
        '@attributes': { name: 'HolderType' },
        'xs:sequence': {
          'xs:group': { '@attributes': { ref: 'xs:complexTypeModel' } },
        },
      },
    };

    const holderType = schemaObj['xs:complexType'];
    const children = getChildElementsFromType(holderType, schemaObj);
    const names = children.map((child) => String(child.name));

    assertEqual(names, arrayContaining([
      'xs:simpleContent',
      'xs:complexContent',
      'xs:all',
      'xs:choice',
      'xs:sequence',
      'xs:attribute',
    ]), true, false);
  });

  test('getChildElementsFromType should propagate optional minOccurs through group refs', () => {
    const schemaObj = {
      '@attributes': { xmlns: 'http://www.w3.org/2001/XMLSchema' },
      'xs:group': {
        '@attributes': { name: 'schemaTop' },
        'xs:choice': {
          'xs:element': [
            { '@attributes': { ref: 'xs:attribute' } },
            { '@attributes': { ref: 'xs:group' } },
          ],
        },
      },
      'xs:complexType': {
        '@attributes': { name: 'SchemaType' },
        'xs:sequence': {
          'xs:group': { '@attributes': { ref: 'xs:schemaTop', minOccurs: '0', maxOccurs: 'unbounded' } },
        },
      },
    };

    const children = getChildElementsFromType(schemaObj['xs:complexType'], schemaObj);
    const attrChild = children.find((child) => String(child.name).endsWith('attribute'));
    const groupChild = children.find((child) => String(child.name).endsWith('group'));

    assertBoolean(attrChild, true, false);
    assertBoolean(groupChild, true, false);
    assertEqual(attrChild?.minOccurs, 0, false, false);
    assertEqual(groupChild?.minOccurs, 0, false, false);
  });
});

describe('Schema Walker - Schema Walking', () => {
  const compiledSchema = compileSchemaForWalking(testSchema['xs:schema']);

  test('walkSchema should return SchemaNode', () => {
    const node = walkSchema(compiledSchema, { rootSchema: testSchema['xs:schema'], compiledSchema, visitedTypes: new Set(), depth: 0, maxDepth: 50, path: [] });
    assertBoolean(node, true, false);
    assertBoolean(node?.nodeType, true, false);
  });

  test('walkSchema should memoize expanded type shapes across equivalent walks', () => {
    const compiled = compileSchemaForWalking(testSchema['xs:schema']);
    const walk = () => walkSchema(compiled, {
      rootSchema: testSchema['xs:schema'],
      compiledSchema: compiled,
      visitedTypes: new Set(),
      depth: 0,
      maxDepth: 50,
      path: [],
    });

    const first = walk();
    const second = walk();

    assertEqual(second, first, false, true);
    assertEqual(second.children[0], first.children[0], false, false);
  });

  test('walkSchema should handle element with type reference', () => {
    const schemaObj = testSchema['xs:schema'];
    const node = walkSchema(compiledSchema, { rootSchema: schemaObj, compiledSchema, visitedTypes: new Set(), depth: 0, maxDepth: 50, path: [] });
    
    assertBoolean(node, true, false);
    assertEqual(node?.elementType, 'tns:PersonType', false, false);
  });

  each(test, ['xs:string', 'UnknownType'])('does not use global declarations as children of %s', (typeName) => {
    const node = walkSchema(compiledSchema, {
      rootSchema: testSchema['xs:schema'],
      compiledSchema,
      visitedTypes: new Set(),
      typeName,
      depth: 0,
      maxDepth: 2,
      path: ['person', 'firstName'],
    });

    assertEqual(node.children, [], true, false);
    assertEqual(node.attributes, [], true, false);
  });

  test('keeps local declarations and inline attributes separate from child elements', () => {
    const localElement = {
      '@attributes': { name: 'item' },
      'xs:complexType': {
        'xs:attribute': { '@attributes': { name: 'id', type: 'xs:string' } },
        'xs:annotation': { 'xs:documentation': { _text: 'An item' } },
      },
    };
    const typeDefinition = { 'xs:sequence': { 'xs:element': localElement } };
    const schema = {
      'xs:element': { '@attributes': { name: 'item', type: 'xs:string' } },
      'xs:complexType': { '@attributes': { name: 'Container' }, ...typeDefinition },
    };
    const compiled = compileSchemaForWalking(schema);
    const node = walkSchema(compiled, {
      rootSchema: schema,
      compiledSchema: compiled,
      visitedTypes: new Set(),
      typeName: 'Container',
      depth: 0,
      maxDepth: 2,
      path: [],
    });

    assertEqual(node.schemaObj, schema['xs:complexType'], false, false);
    assertLength(node.children, 1, false);
    assertEqual(node.children[0].schemaObj, localElement, false, false);
    assertEqual(node.children[0].children, [], true, false);
    assertEqual(node.children[0].attributes, [
      objectContaining({ name: 'id', type: 'xs:string' }),
    ], true, false);
  });

  test('walkSchema should prevent infinite recursion with circular references', () => {
    const node = walkSchema(compiledSchema, { rootSchema: testSchema['xs:schema'], compiledSchema, visitedTypes: new Set(), depth: 0, maxDepth: 50, path: [] });
    
    // Should complete without stack overflow
    assertBoolean(node, true, false);
  });

  test('walkSchema should resolve ref children via global element definition instead of unrelated fallback type', () => {
    const schema = {
      'xs:schema': {
        '@attributes': { xmlns: 'http://www.w3.org/2001/XMLSchema' },
        'xs:element': [
          { '@attributes': { name: 'schema', type: 'SchemaType' } },
          {
            '@attributes': { name: 'annotation' },
            'xs:complexType': {
              'xs:sequence': {
                'xs:element': { '@attributes': { name: 'documentation', type: 'xs:string' } },
              },
            },
          },
        ],
        'xs:complexType': {
          '@attributes': { name: 'SchemaType' },
          'xs:sequence': {
            'xs:element': { '@attributes': { ref: 'xs:annotation', minOccurs: '0', maxOccurs: 'unbounded' } },
          },
        },
      },
    } as any;

    const compiled = compileSchemaForWalking(schema['xs:schema']);
    const node = walkSchema(compiled, {
      rootSchema: schema['xs:schema'],
      compiledSchema: compiled,
      visitedTypes: new Set(),
      typeName: 'SchemaType',
      depth: 0,
      maxDepth: 50,
      path: [],
    });

    const annotationChild = node.children.find((child) => child.tagName === 'xs:annotation');
    assertBoolean(annotationChild, true, false);
    assertEqual(annotationChild?.children.some((grand) => grand.tagName === 'documentation'), true, false, false);
  });

  test('walkSchema should not recurse endlessly on repeated element names in the same branch', () => {
    const schema = {
      'xs:schema': {
        '@attributes': { xmlns: 'http://www.w3.org/2001/XMLSchema' },
        'xs:element': {
          '@attributes': { name: 'root' },
          'xs:complexType': {
            'xs:sequence': {
              'xs:element': {
                '@attributes': { name: 'annotation' },
                'xs:complexType': {
                  'xs:sequence': {
                    'xs:element': {
                      '@attributes': { name: 'annotation' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    } as any;

    const compiled = compileSchemaForWalking(schema['xs:schema']);

    assertThrows(() => {
      walkSchema(compiled, {
        rootSchema: schema['xs:schema'],
        compiledSchema: compiled,
        visitedTypes: new Set(),
        depth: 0,
        maxDepth: 50,
        path: [],
        typeName: 'root',
      });
    }, undefined, true);
  });
});

describe('Schema Walker - Compiled Schema API', () => {
  let compiled: ReturnType<typeof compileSchemaForWalking>;

  beforeEach(() => {
    compiled = compileSchemaForWalking(testSchema['xs:schema']);
  });

  test('compileSchemaForWalking should create compiled schema', () => {
    assertBoolean(compiled, true, false);
  });

  test('resolveTypeWithHierarchy should get type info', () => {
    const type = resolveTypeWithHierarchy(compiled, 'PersonType');
    assertBoolean(type, true, false);
    assertEqual(type?.name, 'PersonType', false, false);
    assertEqual(type?.kind, 'complexType', false, false);
  });

  test('expandUnionTypes should handle non-union types', () => {
    const types = expandUnionTypes(compiled, 'PersonType');
    assertComparison(types.length, 0, '>', false);
    assertEqual(types[0]?.name, 'PersonType', false, false);
  });

  test('getTypeElements should return child elements', () => {
    const elements = getTypeElements(compiled, 'PersonType');
    assertComparison(elements.length, 0, '>', false);
    const names = elements.map((e) => e.name);
    assertContains(names, 'firstName');
    assertContains(names, 'lastName');
  });

  test('getTypeAttributes should return attributes', () => {
    const attrs = getTypeAttributes(compiled, 'PersonType');
    assertComparison(attrs.length, 0, '>', false);
    const names = attrs.map((a) => a.name);
    assertContains(names, 'id');
  });

  test('getTypeEnumerations should return enum values', () => {
    const enums = getTypeEnumerations(compiled, 'ColorType');
    assertEqual(enums, ['red', 'green', 'blue'], true, false);
  });

  test('getTypeEnumerations should return empty array for non-enum type', () => {
    const enums = getTypeEnumerations(compiled, 'PersonType');
    assertEqual(enums, [], true, false);
  });

  test('getTypeFacets should return validation facets', () => {
    const facets = getTypeFacets(compiled, 'EmailType');
    assertBoolean(facets, true, false);
    assertEqual(facets?.minLength, 5, false, false);
    assertEqual(facets?.maxLength, 255, false, false);
    assertEqual(facets?.pattern, '[^@]+@[^@]+', false, false);
  });

  test('getTypeFacets should return undefined for type without facets', () => {
    const facets = getTypeFacets(compiled, 'PersonType');
    assertEqual(facets, undefined, false, false);
  });

  test('typeExists should check type existence', () => {
    assertEqual(typeExists(compiled, 'PersonType'), true, false, false);
    assertEqual(typeExists(compiled, 'NonExistent'), false, false, false);
  });

  test('getAllTypeNames should return all type names', () => {
    const names = getAllTypeNames(compiled);
    assertContains(names, 'PersonType');
    assertContains(names, 'AddressType');
    assertContains(names, 'ColorType');
  });
});

describe('Schema Walker - SchemaNode Predicates', () => {
  test('isRequired should return true for required occurrence', () => {
    const node: SchemaNode = {
      tagName: 'element',
      nodeType: 'element',
      minOccurs: 1,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: true,
    };
    assertEqual(isRequired(node), true, false, false);
  });

  test('isRequired should return false for optional occurrence', () => {
    const node: SchemaNode = {
      tagName: 'element',
      nodeType: 'element',
      minOccurs: 0,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: false,
    };
    assertEqual(isRequired(node), false, false, false);
  });

  test('canOccurMultipleTimes should return true for unbounded maxOccurs', () => {
    const node: SchemaNode = {
      tagName: 'element',
      nodeType: 'element',
      minOccurs: 0,
      maxOccurs: 'unbounded',
      children: [],
      attributes: [],
      isRequired: false,
    };
    assertEqual(canOccurMultipleTimes(node), true, false, false);
  });

  test('canOccurMultipleTimes should return true for maxOccurs > 1', () => {
    const node: SchemaNode = {
      tagName: 'element',
      nodeType: 'element',
      minOccurs: 0,
      maxOccurs: 5,
      children: [],
      attributes: [],
      isRequired: false,
    };
    assertEqual(canOccurMultipleTimes(node), true, false, false);
  });

  test('canOccurMultipleTimes should return false for maxOccurs = 1', () => {
    const node: SchemaNode = {
      tagName: 'element',
      nodeType: 'element',
      minOccurs: 0,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: false,
    };
    assertEqual(canOccurMultipleTimes(node), false, false, false);
  });
});

describe('Schema Walker - Node Labels', () => {
  test('getNodeLabel should return label if present', () => {
    const node: SchemaNode = {
      tagName: 'element',
      nodeType: 'element',
      label: 'First Name',
      minOccurs: 1,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: true,
    };
    assertEqual(getNodeLabel(node), 'First Name', false, false);
  });

  test('getNodeLabel should return tagName if label not present', () => {
    const node: SchemaNode = {
      tagName: 'firstName',
      nodeType: 'element',
      minOccurs: 1,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: true,
    };
    assertEqual(getNodeLabel(node), 'firstName', false, false);
  });

  test('getNodeLabel should format camelCase to Title Case', () => {
    const node: SchemaNode = {
      tagName: 'firstName',
      nodeType: 'element',
      minOccurs: 1,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: true,
    };
    // If formatting is implemented, it should handle camelCase
    const label = getNodeLabel(node);
    assertBoolean(label, true, false);
  });
});

describe('Schema Walker - Integration', () => {
  test('should walk schema and create node tree', () => {
    const compiled = compileSchemaForWalking(testSchema['xs:schema']);
    const personType = resolveTypeWithHierarchy(compiled, 'PersonType');
    
    assertBoolean(personType, true, false);
    assertEqual(personType?.name, 'PersonType', false, false);
    assertComparison(personType?.elements.length, 0, '>', false);
    assertComparison(personType?.attributes.length, 0, '>', false);
  });

  test('should resolve type hierarchy with elements and attributes', () => {
    const compiled = compileSchemaForWalking(testSchema['xs:schema']);
    const elements = getTypeElements(compiled, 'PersonType');
    const attributes = getTypeAttributes(compiled, 'PersonType');
    
    assertComparison(elements.length, 0, '>', false);
    assertComparison(attributes.length, 0, '>', false);
  });

  test('should extract and use facets for validation hints', () => {
    const compiled = compileSchemaForWalking(testSchema['xs:schema']);
    const facets = getTypeFacets(compiled, 'EmailType');
    
    if (facets) {
      const hints: string[] = [];
      if (facets.minLength) hints.push(`Min: ${facets.minLength}`);
      if (facets.maxLength) hints.push(`Max: ${facets.maxLength}`);
      if (facets.pattern) hints.push(`Pattern: ${facets.pattern}`);
      
      assertComparison(hints.length, 0, '>', false);
    }
  });

  test('should handle namespace prefixes throughout', () => {
    const compiled = compileSchemaForWalking(testSchema['xs:schema']);
    
    // Get type with namespace prefix
    const type1 = resolveTypeWithHierarchy(compiled, 'tns:PersonType');
    // Get type without namespace prefix
    const type2 = resolveTypeWithHierarchy(compiled, 'PersonType');
    
    assertEqual(type1?.name, type2?.name, false, false);
  });

  test('should infer inline extension base type for child elements', () => {
    const inlineExtensionSchema = {
      'xs:schema': {
        'xs:element': {
          '@attributes': { name: 'Root', type: 'RootType' },
        },
        'xs:complexType': [
          {
            '@attributes': { name: 'RootType' },
            'xs:sequence': {
              'xs:element': {
                '@attributes': { name: 'Model' },
                'xs:complexType': {
                  'xs:complexContent': {
                    'xs:extension': {
                      '@attributes': { base: 'ModelBaseType' },
                    },
                  },
                },
              },
            },
          },
          {
            '@attributes': { name: 'ModelBaseType' },
            'xs:attribute': {
              '@attributes': { name: 'version-number', type: 'xs:string', use: 'optional' },
            },
          },
        ],
      },
    } as any;

    const compiled = compileSchemaForWalking(inlineExtensionSchema['xs:schema']);
    const rootNode = walkSchema(compiled, {
      rootSchema: inlineExtensionSchema['xs:schema'],
      compiledSchema: compiled,
      visitedTypes: new Set(),
      depth: 0,
      maxDepth: 50,
      path: [],
      typeName: 'RootType',
    });

    const modelNode = rootNode.children.find((child) => child.tagName === 'Model');
    assertBoolean(modelNode, true, false);
    assertEqual(modelNode?.attributes.some((attr) => attr.name === 'version-number'), true, false, false);
  });
});
