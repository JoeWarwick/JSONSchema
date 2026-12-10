import { describe, test } from 'node:test';
import { assertEqual } from '~/test/node-test-helpers';
import {
  removeDeletedJsonSchemaValues,
  removeDeletedXsdSchemaValues,
  renameJsonInstancePropertyAtSchemaPath,
} from './instance-rebinding';

describe('instance schema rebinding', () => {
  test('removes deleted JSON properties recursively while preserving remaining values', () => {
    const previousSchema = {
      type: 'object',
      properties: {
        keep: { type: 'string' },
        remove: { type: 'string' },
        invalidAfterEdit: { type: 'string' },
        nested: {
          type: 'object',
          properties: {
            keepNested: { type: 'string' },
            removeNested: { type: 'string' },
          },
        },
        rows: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              keepRowValue: { type: 'string' },
              removeRowValue: { type: 'string' },
            },
          },
        },
      },
    };
    const nextSchema = {
      type: 'object',
      properties: {
        keep: { type: 'string' },
        invalidAfterEdit: { type: 'number' },
        nested: {
          type: 'object',
          properties: { keepNested: { type: 'string' } },
        },
        rows: {
          type: 'array',
          items: {
            type: 'object',
            properties: { keepRowValue: { type: 'string' } },
          },
        },
      },
    };
    const instance = {
      keep: 'kept',
      remove: 'removed',
      invalidAfterEdit: 'still visible for correction',
      nested: { keepNested: 'nested kept', removeNested: 'nested removed' },
      rows: [{ keepRowValue: 'row kept', removeRowValue: 'row removed' }],
    };

    assertEqual(
      removeDeletedJsonSchemaValues(previousSchema, nextSchema, instance),
      {
        keep: 'kept',
        invalidAfterEdit: 'still visible for correction',
        nested: { keepNested: 'nested kept' },
        rows: [{ keepRowValue: 'row kept' }],
      },
      true,
      false,
    );
  });

  test('renames nested JSON properties including properties under array items', () => {
    const instance = {
      person: { oldName: 'Ada' },
      people: [{ oldName: 'Grace' }, { oldName: 'Katherine' }],
    };

    const personRenamed = renameJsonInstancePropertyAtSchemaPath(
      instance,
      ['properties', 'person'],
      'oldName',
      'name',
    );
    const result = renameJsonInstancePropertyAtSchemaPath(
      personRenamed,
      ['properties', 'people', 'items'],
      'oldName',
      'name',
    );

    assertEqual(
      result,
      {
        person: { name: 'Ada' },
        people: [{ name: 'Grace' }, { name: 'Katherine' }],
      },
      true,
      false,
    );
  });

  test('preserves XML values when XSD declarations are renamed in place', () => {
    const previousSchema = {
      'xs:schema': {
        'xs:element': { '@attributes': { name: 'person' } },
        'xs:complexType': {
          '@attributes': { name: 'PersonType' },
          'xs:sequence': {
            'xs:element': { '@attributes': { name: 'firstName', type: 'xs:string' } },
          },
          'xs:attribute': { '@attributes': { name: 'code', use: 'optional' } },
        },
      },
    };
    const nextSchema = {
      'xs:schema': {
        'xs:element': { '@attributes': { name: 'person' } },
        'xs:complexType': {
          '@attributes': { name: 'PersonType' },
          'xs:sequence': {
            'xs:element': { '@attributes': { name: 'givenName', type: 'xs:string' } },
          },
          'xs:attribute': { '@attributes': { name: 'identifier', use: 'optional' } },
        },
      },
    };
    const instance = {
      person: {
        '@attributes': { code: 'A1' },
        firstName: { _text: 'Ada' },
        __childrenInOrder: [{ tagName: 'firstName', value: { _text: 'Ada' } }],
      },
    };

    assertEqual(
      removeDeletedXsdSchemaValues(previousSchema, nextSchema, instance),
      {
        person: {
          '@attributes': { identifier: 'A1' },
          givenName: { _text: 'Ada' },
          __childrenInOrder: [{ tagName: 'givenName', value: { _text: 'Ada' } }],
        },
      },
      true,
      false,
    );
  });

  test('removes deleted XSD elements and attributes from the instance', () => {
    const previousSchema = {
      'xs:schema': {
        'xs:element': { '@attributes': { name: 'person', type: 'PersonType' } },
        'xs:complexType': {
          '@attributes': { name: 'PersonType' },
          'xs:sequence': {
            'xs:element': [
              { '@attributes': { name: 'firstName', type: 'xs:string' } },
              { '@attributes': { name: 'age', type: 'xs:int' } },
            ],
          },
          'xs:attribute': [
            { '@attributes': { name: 'code', use: 'optional' } },
            { '@attributes': { name: 'status', use: 'optional' } },
          ],
        },
      },
    };
    const nextSchema = {
      'xs:schema': {
        'xs:element': { '@attributes': { name: 'person', type: 'PersonType' } },
        'xs:complexType': {
          '@attributes': { name: 'PersonType' },
          'xs:sequence': {
            'xs:element': { '@attributes': { name: 'firstName', type: 'xs:string' } },
          },
          'xs:attribute': { '@attributes': { name: 'status', use: 'optional' } },
        },
      },
    };
    const instance = {
      person: {
        '@attributes': { code: 'A1', status: 'active' },
        firstName: { _text: 'Ada' },
        age: { _text: '37' },
        __childrenInOrder: [
          { tagName: 'firstName', value: { _text: 'Ada' } },
          { tagName: 'age', value: { _text: '37' } },
        ],
      },
    };

    assertEqual(
      removeDeletedXsdSchemaValues(previousSchema, nextSchema, instance),
      {
        person: {
          '@attributes': { status: 'active' },
          firstName: { _text: 'Ada' },
          __childrenInOrder: [
            { tagName: 'firstName', value: { _text: 'Ada' } },
          ],
        },
      },
      true,
      false,
    );
  });
});
