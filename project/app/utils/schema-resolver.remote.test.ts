import { after as afterAll, before as beforeAll, describe, test } from 'node:test';
import { assertBoolean, assertEqual, mockFunction } from '~/test/node-test-helpers';
import { resolveSchema } from './schema-resolver';
import * as fs from 'fs';
import * as path from 'path';

const remoteSchema = {
  $id: 'https://example.com/user-profile.schema.json',
  type: 'object',
  properties: {
    firstName: { type: 'string' },
    phone: { type: 'string' }
  }
};

const unresolved = {
  $id: 'https://example.com/health-record.schema.json',
  type: 'object',
  properties: {
    emergencyContact: { $ref: 'https://example.com/user-profile.schema.json' }
  }
} as any;

describe('schema-resolver remote $ref', () => {
  const schemaFile = path.resolve(process.cwd(), 'public/schemas/user-profile.schema.json');
  let originalFetch: any;

  beforeAll(() => {
    originalFetch = (global as any).fetch;
  });

  afterAll(() => {
    (global as any).fetch = originalFetch;
  });

  test('resolveSchema inlines remote https $ref via fetch', async () => {
    const unresolved = {
      $id: 'https://example.com/health-record.schema.json',
      type: 'object',
      properties: {
        emergencyContact: { $ref: 'https://example.com/user-profile.schema.json' }
      }
    } as any;

    const body = fs.readFileSync(schemaFile, 'utf-8');
    let parsed = {} as any;
    try { parsed = JSON.parse(body); } catch { parsed = {}; }

    // Mock global fetch to return the local schema file
    (global as any).fetch = mockFunction().mock.mockImplementation(async () => {
      return {
        ok: true,
        json: async () => parsed,
        text: async () => body,
        headers: { get: () => 'application/json' }
      } as any;
    });

    const resolved = await resolveSchema(unresolved);

    // Expect the emergencyContact to be expanded into an object with nested properties
    assertBoolean(resolved, true, false);
    // properties -> emergencyContact -> properties -> firstName/phone should exist
    const em = (resolved as any).properties?.emergencyContact;
    assertBoolean(em, true, false);
    assertBoolean(em.properties, true, false);
    assertBoolean(em.properties.firstName, true, false);
    assertBoolean(em.properties.phone, true, false);
  });
});

describe('schema-resolver remote $ref', () => {
  const schemaFile = path.resolve(process.cwd(), 'public/schemas/user-profile.schema.json');
  let originalFetch: any;

  beforeAll(() => {
    originalFetch = (global as any).fetch;
  });

  afterAll(() => {
    (global as any).fetch = originalFetch;
  });

  test('resolveSchema inlines remote https $ref via fetch', async () => {
    const unresolved = {
      $id: 'https://example.com/health-record.schema.json',
      type: 'object',
      properties: {
        emergencyContact: { $ref: 'https://example.com/user-profile.schema.json' }
      }
    } as any;

    const body = fs.readFileSync(schemaFile, 'utf-8');
    let parsed = {};
    try { parsed = JSON.parse(body); } catch { parsed = {}; }

    // Mock global fetch to return the local schema file
    (global as any).fetch = mockFunction().mock.mockImplementation(async () => {
      return {
        ok: true,
        json: async () => parsed,
        text: async () => body,
        headers: { get: () => 'application/json' }
      } as any;
    });

    const resolved = await resolveSchema(unresolved);

    // Expect the emergencyContact to be expanded into an object with nested properties
    assertBoolean(resolved, true, false);
    // properties -> emergencyContact -> properties -> firstName/phone should exist
    const em = (resolved as any).properties?.emergencyContact;
    assertBoolean(em, true, false);
    assertBoolean(em.properties, true, false);
    assertBoolean(em.properties.firstName, true, false);
    assertBoolean(em.properties.phone, true, false);
  });
});

describe('remote $ref resolution', () => {
  beforeAll(() => {
    (global as any).fetch = mockFunction().mock.mockImplementation(async (url: string) => {
      if (url === 'https://example.com/user-profile.schema.json') {
        return {
          ok: true,
          headers: { get: () => 'application/json' },
          json: async () => remoteSchema,
          text: async () => JSON.stringify(remoteSchema)
        };
      }
      return { ok: false, status: 404, headers: { get: () => 'text/plain' }, text: async () => 'Not found' };
    });
  });

  afterAll(() => {
    delete (global as any).fetch;
  });

  test('resolves https remote $ref via fetch', async () => {
    const resolved = await resolveSchema(unresolved as any);
    // Debug logging removed
    assertBoolean(resolved, true, false);
    assertBoolean((resolved as any).properties, true, false);
    const ec = (resolved as any).properties.emergencyContact;
    assertBoolean(ec, true, false);
    assertEqual(ec.type, 'object', false, false);
    assertBoolean(ec.properties.firstName, true, false);
  });
});
