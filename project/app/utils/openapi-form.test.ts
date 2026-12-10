import { describe, it } from 'node:test';
import { assertContains, assertEqual, assertPartial, assertThrows } from '~/test/node-test-helpers';
import Ajv2020 from 'ajv/dist/2020';
import { createWorkbench, exportWorkbench, importWorkbench } from '../state/workspace';
import { emptyOpenApi, newApiEndpoint, OPENAPI_STORAGE_KEY, type OpenApiDefinition } from './openapi';
import { API_FORM_ORIGIN_KEY, apiFormStatus, createRequestForm, parseApiFormOrigin, requestFormSchema } from './openapi-form';

function fixture(): OpenApiDefinition {
  return {
    ...emptyOpenApi(),
    sources: [{
      id: 's', workbenchId: 's', name: 'Models', format: 'schema', revision: '', diagnostics: [], proposals: [],
      schemas: {
        Person: { type: 'object', required: ['name'], properties: {
          name: { type: 'string', minLength: 2 }, address: { $ref: '#/components/schemas/Address' },
          friend: { $ref: '#/components/schemas/Person' },
        } },
        Address: { type: 'object', properties: { city: { type: 'string' } } },
      },
    }],
    endpoints: [{ ...newApiEndpoint(), id: 'post', method: 'post', path: '/people', requestSchema: 'Person' }],
  };
}

describe('OpenAPI request forms', () => {
  it('bundles reusable and recursive component references into an independently valid form schema', () => {
    const definition = fixture();
    const original = JSON.stringify(definition);
    const schema = requestFormSchema(definition, 'post');
    const validate = new Ajv2020({ strict: false }).compile(schema);
    assertEqual(validate({ name: 'Alice', address: { city: 'Sydney' }, friend: { name: 'Bob' } }), true, false, false);
    assertEqual(validate({ name: 'A' }), false, false, false);
    assertEqual(validate({ address: { city: 3 } }), false, false, false);
    assertEqual(JSON.stringify(definition), original, false, false);
    assertContains(JSON.stringify(schema), '#/components/schemas/Person');
  });

  it('opens Instance Form and preserves schema and provenance through export/import', () => {
    const bench = createRequestForm(fixture(), 'post', { id: 'api', name: 'People API' });
    assertEqual(bench.kind, 'json', false, false);
    assertEqual(bench.entries['schema-sculptor-active-tab'], 'instance', false, false);
    const origin = parseApiFormOrigin(bench.entries[API_FORM_ORIGIN_KEY]);
    assertPartial(origin, { workbenchId: 'api', endpointId: 'post', schemaName: 'Person', path: '/people' }, false);
    assertEqual(importWorkbench(exportWorkbench(bench), 'copy').entries, bench.entries, true, false);
  });

  it('detects contract changes and closed sources without altering generated forms', () => {
    const definition = fixture();
    const source = createWorkbench('openapi', 'api', 'API');
    source.entries[OPENAPI_STORAGE_KEY] = JSON.stringify(definition);
    const form = createRequestForm(definition, 'post', source);
    const origin = parseApiFormOrigin(form.entries[API_FORM_ORIGIN_KEY]);
    assertEqual(apiFormStatus(origin, [source]), 'current', false, false);
    definition.description = 'Unrelated metadata';
    source.entries[OPENAPI_STORAGE_KEY] = JSON.stringify(definition);
    assertEqual(apiFormStatus(origin, [source]), 'current', false, false);
    definition.endpoints[0].path = '/persons';
    source.entries[OPENAPI_STORAGE_KEY] = JSON.stringify(definition);
    assertEqual(apiFormStatus(origin, [source]), 'changed', false, false);
    assertEqual(apiFormStatus(origin, []), 'closed', false, false);
    assertContains(form.entries['schema-sculptor-schema'], '"minLength":2');
  });

  it('reports missing, disabled, bodyless and boolean contracts instead of generating empty success-shaped forms', () => {
    const definition = fixture();
    assertThrows(() => createRequestForm(definition, 'missing', { id: 'api', name: 'API' }), 'enabled', false);
    definition.endpoints[0].enabled = false;
    assertThrows(() => requestFormSchema(definition, 'post'), 'enabled', false);
    definition.endpoints[0].enabled = true;
    definition.endpoints[0].requestSchema = '';
    assertThrows(() => requestFormSchema(definition, 'post'), 'request schema', false);
    definition.endpoints[0].requestSchema = 'Person';
    definition.sources[0].schemas.Person = true;
    assertThrows(() => requestFormSchema(definition, 'post'), 'Boolean', false);
    assertThrows(() => parseApiFormOrigin('{"version":2}'), 'origin', false);
  });
});
