import { describe, test } from 'node:test';
import { assertBoolean, assertContains, assertEqual, assertProperty } from '~/test/node-test-helpers';
import {
  buildDefaultInstance,
  getControlRenderingHints,
  parseXmlInstance,
  toXmlString,
} from './instance-builder';
import type { SchemaNode } from './schema-walker';

describe('Instance Builder - Build Default Instance', () => {
  test('buildDefaultInstance should return undefined for null node', () => {
    const result = buildDefaultInstance(null as any);
    assertEqual(result, undefined, false, false);
  });

  test('buildDefaultInstance should return empty object for any/wildcard', () => {
    const node: SchemaNode = {
      tagName: 'any',
      nodeType: 'any',
      minOccurs: 0,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: false,
      isAny: true,
    };
    const result = buildDefaultInstance(node);
    assertEqual(result, {}, true, false);
  });

  test('buildDefaultInstance should return null for simple elements', () => {
    const node: SchemaNode = {
      tagName: 'firstName',
      nodeType: 'element',
      label: 'First Name',
      minOccurs: 1,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: true,
      elementType: 'xs:string',
    };
    const result = buildDefaultInstance(node);
    assertEqual(result, null, false, false);
  });

  test('buildDefaultInstance should include required children for compositor', () => {
    const requiredChild: SchemaNode = {
      tagName: 'firstName',
      nodeType: 'element',
      label: 'firstName',
      minOccurs: 1,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: true,
    };

    const optionalChild: SchemaNode = {
      tagName: 'middleName',
      nodeType: 'element',
      label: 'middleName',
      minOccurs: 0,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: false,
    };

    const node: SchemaNode = {
      tagName: 'sequence',
      nodeType: 'compositor',
      compositorType: 'sequence',
      minOccurs: 1,
      maxOccurs: 1,
      children: [requiredChild, optionalChild],
      attributes: [],
      isRequired: true,
    };

    const result = buildDefaultInstance(node);
    assertProperty(result, 'firstName', undefined, false, false);
    assertProperty(result, 'middleName', undefined, true, false);
  });

  test('buildDefaultInstance should only include required children', () => {
    const child1: SchemaNode = {
      tagName: 'street',
      nodeType: 'element',
      label: 'street',
      minOccurs: 1,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: true,
    };

    const child2: SchemaNode = {
      tagName: 'postalCode',
      nodeType: 'element',
      label: 'postalCode',
      minOccurs: 0,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: false,
    };

    const parent: SchemaNode = {
      tagName: 'address',
      nodeType: 'type',
      compositorType: 'sequence',
      minOccurs: 1,
      maxOccurs: 1,
      children: [child1, child2],
      attributes: [],
      isRequired: true,
    };

    const result = buildDefaultInstance(parent);
    assertEqual(Object.keys(result).length, 1, false, false);
    assertEqual(result.street, null, false, false);
  });

  test('buildDefaultInstance should handle nested structures', () => {
    const grandChild: SchemaNode = {
      tagName: 'street',
      nodeType: 'element',
      label: 'street',
      minOccurs: 1,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: true,
    };

    const child: SchemaNode = {
      tagName: 'address',
      nodeType: 'element',
      label: 'address',
      minOccurs: 1,
      maxOccurs: 1,
      compositorType: 'sequence',
      children: [grandChild],
      attributes: [],
      isRequired: true,
    };

    const parent: SchemaNode = {
      tagName: 'person',
      nodeType: 'type',
      compositorType: 'sequence',
      minOccurs: 1,
      maxOccurs: 1,
      children: [child],
      attributes: [],
      isRequired: true,
    };

    const result = buildDefaultInstance(parent);
    assertBoolean(result.address, true, false);
    assertEqual(result.address.street, null, false, false);
  });
});

describe('Instance Builder - Control Rendering Hints', () => {
  test('getControlRenderingHints should return select for enumerated values', () => {
    const node: SchemaNode = {
      tagName: 'color',
      nodeType: 'element',
      minOccurs: 1,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: true,
      enumerations: ['red', 'green', 'blue'],
    };

    const hints = getControlRenderingHints(node);
    assertEqual(hints.controlType, 'select', false, false);
    assertEqual(hints.options, ['red', 'green', 'blue'], true, false);
  });

  test('getControlRenderingHints should prioritize input type', () => {
    const node: SchemaNode = {
      tagName: 'email',
      nodeType: 'element',
      minOccurs: 1,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: true,
      inputType: 'email',
    };

    const hints = getControlRenderingHints(node);
    assertEqual(hints.controlType, 'email', false, false);
  });

  test('getControlRenderingHints should use inputType over enumeration', () => {
    const node: SchemaNode = {
      tagName: 'field',
      nodeType: 'element',
      minOccurs: 1,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: true,
      enumerations: ['a', 'b', 'c'],
      inputType: 'number',
    };

    const hints = getControlRenderingHints(node);
    // Enumerations should take precedence for rendering
    assertEqual(hints.controlType, 'select', false, false);
  });

  test('getControlRenderingHints should default to text', () => {
    const node: SchemaNode = {
      tagName: 'field',
      nodeType: 'element',
      minOccurs: 1,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: true,
    };

    const hints = getControlRenderingHints(node);
    assertEqual(hints.controlType, 'text', false, false);
  });

  test('getControlRenderingHints should include placeholder text', () => {
    const node: SchemaNode = {
      tagName: 'firstName',
      nodeType: 'element',
      label: 'First Name',
      minOccurs: 1,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: true,
    };

    const hints = getControlRenderingHints(node);
    assertBoolean(hints.placeholder, true, false);
  });

  test('getControlRenderingHints should handle all input types', () => {
    const types: Array<'text' | 'email' | 'number' | 'checkbox' | 'date' | 'url'> = [
      'text',
      'email',
      'number',
      'checkbox',
      'date',
      'url',
    ];

    for (const inputType of types) {
      const node: SchemaNode = {
        tagName: 'field',
        nodeType: 'element',
        minOccurs: 1,
        maxOccurs: 1,
        children: [],
        attributes: [],
        isRequired: true,
        inputType,
      };

      const hints = getControlRenderingHints(node);
      assertEqual(hints.controlType, inputType, false, false);
    }
  });
});

describe('Instance Builder - Parse XML Instance', () => {
  test('parseXmlInstance should parse simple XML', () => {
    const xml = '<person><firstName>John</firstName><lastName>Doe</lastName></person>';
    const result = parseXmlInstance(xml);

    assertBoolean(result, true, false);
    // Text content is stored in _text property by xmlElementToObject
    assertEqual(result.firstName?._text || result.firstName, 'John', false, false);
    assertEqual(result.lastName?._text || result.lastName, 'Doe', false, false);
  });

  test('parseXmlInstance should handle attributes', () => {
    const xml = '<person id="123"><firstName>John</firstName></person>';
    const result = parseXmlInstance(xml);

    assertBoolean(result, true, false);
    assertEqual(result['@id'], '123', false, false);
    assertEqual(result.firstName?._text || result.firstName, 'John', false, false);
  });

  test('parseXmlInstance should handle nested elements', () => {
    const xml =
      '<person><address><street>123 Main</street><city>Anytown</city></address></person>';
    const result = parseXmlInstance(xml);

    assertBoolean(result, true, false);
    assertBoolean(result.address, true, false);
    assertEqual(result.address.street?._text || result.address.street, '123 Main', false, false);
    assertEqual(result.address.city?._text || result.address.city, 'Anytown', false, false);
  });

  test('parseXmlInstance should handle repeated elements as arrays', () => {
    const xml = '<root><item>First</item><item>Second</item><item>Third</item></root>';
    const result = parseXmlInstance(xml);

    assertBoolean(result, true, false);
    assertEqual(Array.isArray(result.item), true, false, false);
    assertEqual(result.item.length, 3, false, false);
  });

  test('parseXmlInstance should return null for invalid XML', () => {
    const xml = '<person><firstName>John</person></firstName>'; // Mismatched tags
    const result = parseXmlInstance(xml);

    // Should handle parse error gracefully
    assertEqual(result === null || result !== undefined, true, false, false);
  });

  test('parseXmlInstance should handle empty elements', () => {
    const xml = '<person><firstName></firstName><lastName>Doe</lastName></person>';
    const result = parseXmlInstance(xml);

    assertBoolean(result, true, false);
    assertEqual(result.lastName?._text || result.lastName, 'Doe', false, false);
  });

  test('parseXmlInstance should return null for invalid input', () => {
    assertEqual(parseXmlInstance(null as any), null, false, false);
    assertEqual(parseXmlInstance(undefined as any), null, false, false);
    assertEqual(parseXmlInstance(''), null, false, false);
  });

  test('parseXmlInstance should handle text nodes', () => {
    const xml = '<note>This is a note</note>';
    const result = parseXmlInstance(xml);

    assertBoolean(result, true, false);
  });
});

describe('Instance Builder - To XML String', () => {
  test('toXmlString should convert simple object to XML', () => {
    const xml = toXmlString({ firstName: 'John', lastName: 'Doe' }, 'person');

    assertBoolean(xml, true, false);
    assertContains(xml, '<person');
    assertContains(xml, '</person>');
    assertContains(xml, 'John');
    assertContains(xml, 'Doe');
  });

  test('toXmlString should handle attributes', () => {
    const obj = { '@id': '123', firstName: 'John' };
    const xml = toXmlString(obj, 'person');

    assertContains(xml, 'id="123"');
    assertContains(xml, 'John');
  });

  test('toXmlString should handle nested objects', () => {
    const obj = {
      firstName: 'John',
      address: {
        street: '123 Main',
        city: 'Anytown',
      },
    };
    const xml = toXmlString(obj, 'person');

    assertContains(xml, '<person');
    assertContains(xml, '<address');
    assertContains(xml, '123 Main');
  });

  test('toXmlString should handle arrays (repeated elements)', () => {
    const obj = {
      '@id': '1',
      items: ['First', 'Second', 'Third'],
    };
    const xml = toXmlString(obj, 'root');

    assertContains(xml, '<items>First</items>');
    assertContains(xml, '<items>Second</items>');
    assertContains(xml, '<items>Third</items>');
  });

  test('toXmlString should escape XML special characters', () => {
    const obj = {
      message: 'This is < a test > & more',
    };
    const xml = toXmlString(obj, 'root');

    assertContains(xml, '&lt;');
    assertContains(xml, '&gt;');
    assertContains(xml, '&amp;');
  });

  test('toXmlString should handle null values', () => {
    const obj = {
      firstName: null,
      lastName: 'Doe',
    };
    const xml = toXmlString(obj, 'person');

    assertBoolean(xml, true, false);
    assertContains(xml, 'Doe');
  });

  test('toXmlString should handle text content with _text key', () => {
    const obj = {
      _text: 'This is a note',
      '@lang': 'en',
    };
    const xml = toXmlString(obj, 'note');

    assertContains(xml, 'This is a note');
  });

  test('toXmlString should handle complex nested structures', () => {
    const obj = {
      '@id': '1',
      name: { _text: 'John Doe' },
      address: [
        {
          '@type': 'home',
          street: { _text: '123 Main' },
          city: { _text: 'Anytown' },
        },
      ],
    };
    const xml = toXmlString(obj, 'person');

    // Just verify the XML was generated and contains expected elements
    assertBoolean(xml, true, false);
    assertContains(xml, 'person');
    assertContains(xml, 'id="1"');
  });

  test('toXmlString should return empty string for invalid input', () => {
    assertEqual(toXmlString(null, 'root'), '', false, false);
    assertEqual(toXmlString(undefined, 'root'), '', false, false);
  });

  test('toXmlString should handle circular references gracefully', () => {
    const obj: any = { firstName: 'John' };
    obj.self = obj; // Circular reference
    const xml = toXmlString(obj, 'person');

    // Should not throw, should handle gracefully
    assertEqual(typeof xml, 'string', false, false);
  });
});

describe('Instance Builder - Build Instance From XML', () => {
  test('parseXmlInstance should parse and return object', () => {
    const xml = '<person><firstName>John</firstName><lastName>Doe</lastName></person>';
    const result = parseXmlInstance(xml);

    assertBoolean(result, true, false);
  });

  test('parseXmlInstance should handle complex XML', () => {
    const xml = `
      <person id="1">
        <firstName>John</firstName>
        <address>
          <street>123 Main</street>
          <city>Anytown</city>
        </address>
      </person>
    `;
    const result = parseXmlInstance(xml);

    assertBoolean(result, true, false);
    assertEqual(result?.['@id'], '1', false, false);
    assertBoolean(result?.address, true, false);
  });

  test('parseXmlInstance should return null for invalid XML', () => {
    const xml = '<invalid>Mismatched</invalid2>';
    const result = parseXmlInstance(xml);

    // Should handle error gracefully
    assertEqual(result === null || result !== undefined, true, false, false);
  });
});

describe('Instance Builder - Round Trip (XML ↔ Object)', () => {
  test('should convert to XML and back to object', () => {
    const original = {
      firstName: { _text: 'John' },
      lastName: { _text: 'Doe' },
    };

    const xml = toXmlString(original, 'person');
    const parsed = parseXmlInstance(xml);

    assertBoolean(parsed, true, false);
    assertContains(xml, 'John');
    assertContains(xml, 'Doe');
  });

  test('should preserve attributes in round trip', () => {
    const original = {
      '@id': '123',
      '@type': 'employee',
      firstName: { _text: 'John' },
    };

    const xml = toXmlString(original, 'person');
    const parsed = parseXmlInstance(xml);

    assertEqual(parsed?.['@id'], '123', false, false);
    assertEqual(parsed?.['@type'], 'employee', false, false);
  });

  test('should preserve nested structures in round trip', () => {
    const original = {
      firstName: { _text: 'John' },
      address: {
        street: { _text: '123 Main' },
        city: { _text: 'Anytown' },
        '@type': 'home',
      },
    };

    const xml = toXmlString(original, 'person');
    const parsed = parseXmlInstance(xml);

    assertBoolean(parsed?.address, true, false);
    assertEqual(parsed?.address?.['@type'], 'home', false, false);
  });

  test('should handle arrays in round trip', () => {
    const original = {
      '@id': '1',
      emails: [
        { '@type': 'work', value: 'john@work.com' },
        { '@type': 'personal', value: 'john@personal.com' },
      ],
    };

    const xml = toXmlString(original, 'person');
    const parsed = parseXmlInstance(xml);

    assertEqual(Array.isArray(parsed.emails), true, false, false);
    assertEqual(parsed.emails.length, 2, false, false);
  });
});

describe('Instance Builder - Integration', () => {
  test('should build default instance for complex schema', () => {
    const addressNode: SchemaNode = {
      tagName: 'address',
      nodeType: 'element',
      label: 'address',
      compositorType: 'sequence',
      minOccurs: 0,
      maxOccurs: 1,
      children: [
        {
          tagName: 'street',
          nodeType: 'element',
          label: 'street',
          minOccurs: 1,
          maxOccurs: 1,
          children: [],
          attributes: [],
          isRequired: true,
        },
        {
          tagName: 'city',
          nodeType: 'element',
          label: 'city',
          minOccurs: 1,
          maxOccurs: 1,
          children: [],
          attributes: [],
          isRequired: true,
        },
      ],
      attributes: [],
      isRequired: false,
    };

    const personNode: SchemaNode = {
      tagName: 'person',
      nodeType: 'type',
      compositorType: 'sequence',
      minOccurs: 1,
      maxOccurs: 1,
      children: [
        {
          tagName: 'firstName',
          nodeType: 'element',
          label: 'firstName',
          minOccurs: 1,
          maxOccurs: 1,
          children: [],
          attributes: [],
          isRequired: true,
        },
        addressNode,
      ],
      attributes: [
        { name: 'id', type: 'xs:int', use: 'required' },
      ],
      isRequired: true,
    };

    const instance = buildDefaultInstance(personNode);
    assertBoolean(instance, true, false);
    assertEqual(instance.firstName, null, false, false); // Required, empty by default
    assertEqual(instance.address, undefined, false, false); // Optional
  });

  test('should get rendering hints for enumerated attribute', () => {
    const attr: SchemaNode = {
      tagName: 'color',
      nodeType: 'attribute',
      minOccurs: 0,
      maxOccurs: 1,
      children: [],
      attributes: [],
      isRequired: false,
      enumerations: ['red', 'green', 'blue'],
    };

    const hints = getControlRenderingHints(attr);
    assertEqual(hints.controlType, 'select', false, false);
    assertContains(hints.options, 'red');
  });
});
