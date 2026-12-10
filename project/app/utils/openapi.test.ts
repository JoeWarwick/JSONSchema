import { describe, it } from 'node:test';
import { assertContains, assertEqual, assertLength, assertPartial, assertRejects, assertThrows, each } from '~/test/node-test-helpers';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { createWorkbench, exportWorkbench, importWorkbench, contentFingerprint } from '../state/workspace';
import { emptyOpenApi, generateOpenApi, newApiEndpoint, OPENAPI_STORAGE_KEY, parseOpenApi, type ApiSource } from './openapi';
import { importOpenApiDocument } from './openapi-import';
import { snapshotApiSource } from './openapi-source';
import { parseMarkup } from './markup';

export function entityFixture() {
  const bench = createWorkbench('erd', 'entity', 'Store');
  bench.entries['schema-sculptor-erd'] = JSON.stringify({
    tables: [{
      id: 'Customers', name: 'Customers', clrName: 'Customer', navigations: [],
      columns: [
        { name: 'TenantId', type: 'Guid', isNullable: false, isPrimaryKey: true, isForeignKey: false },
        { name: 'Id', type: 'int', isNullable: false, isPrimaryKey: true, isForeignKey: false },
        { name: 'Name', type: 'string', isNullable: false, isPrimaryKey: false, isForeignKey: false },
        { name: 'Email', type: 'string', isNullable: true, isPrimaryKey: false, isForeignKey: false },
      ],
    }], relationships: [], sourceFiles: [], diagnostics: [],
  });
  return bench;
}

describe('OpenAPI 3.1 generation', () => {
  it('converts ERD columns and composite keys into editable CRUD proposals and validates against the official schema', async () => {
    const source = await snapshotApiSource(entityFixture());
    const definition = { ...emptyOpenApi(), sources: [source], endpoints: source.proposals, server: 'https://api.example.test/v1' };
    const document = generateOpenApi(definition);
    assertLength(source.proposals, 5, false);
    assertPartial(source.proposals[0], { method: 'get', responseArray: true, path: '/Customers' }, false);
    assertPartial(source.proposals[2], {
      path: '/Customers/{TenantId}/{Id}',
      parameters: [{ name: 'TenantId', schema: { type: 'string', format: 'uuid' } }, { name: 'Id', schema: { type: 'integer', format: 'int32' } }],
    }, false);
    assertPartial(source.schemas.Store_Customers, {
      type: 'object', required: ['TenantId', 'Id', 'Name'],
      properties: { Email: { anyOf: [{ type: 'string' }, { type: 'null' }] } },
    }, false);
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    // AJV cannot resolve this document's nested dynamic anchor correctly. There
    // are no dialect overrides here, so bind it to the same local schema rule.
    const officialSchema = JSON.parse(readFileSync(resolve(process.cwd(), 'public', 'schemas', 'openapi-3.1.schema.json'), 'utf8'), (_key, value) =>
      value?.$dynamicRef === '#meta' ? { $ref: '#/$defs/schema' } : value);
    const validate = ajv.compile(officialSchema);
    const valid = validate(document);
    if (!valid) throw new Error(JSON.stringify(validate.errors, null, 2));
    assertEqual(valid, true, false, false);
    assertEqual(validate.errors, null, false, false);
    assertContains(JSON.stringify(document), '"Location"');
    source.proposals[4].enabled = false;
    const withoutDelete = JSON.stringify(generateOpenApi(definition));
    assertContains(withoutDelete, '"delete"', true);
  });

  it('does not invent a primary key for tables without one', async () => {
    const bench = entityFixture();
    const model = JSON.parse(bench.entries['schema-sculptor-erd']);
    model.tables[0].columns.forEach((column: { isPrimaryKey: boolean }) => { column.isPrimaryKey = false; });
    model.tables[0].columns[2].type = 'CustomValue';
    bench.entries['schema-sculptor-erd'] = JSON.stringify(model);
    const source = await snapshotApiSource(bench);
    assertLength(source.proposals, 2, false);
    assertContains(source.diagnostics.join(' '), 'no primary key');
    assertContains(source.diagnostics.join(' '), 'Unknown ERD type');
  });

  it('keeps schema sources optional and binds multiple schemas manually', async () => {
    const a = createWorkbench('json', 'a', 'Request');
    a.entries['schema-sculptor-schema'] = '{"type":"object","properties":{"text":{"type":"string"}}}';
    const b = createWorkbench('yaml', 'b', 'Response');
    b.entries['schema-sculptor-schema'] = '{"type":"object","properties":{"ok":{"type":"boolean"}}}';
    const sources = await Promise.all([snapshotApiSource(a), snapshotApiSource(b)]);
    assertEqual(sources.every(source => !source.proposals.length), true, false, false);
    const document = generateOpenApi({
      ...emptyOpenApi(), sources,
      endpoints: [{ ...newApiEndpoint(), method: 'post', path: '/messages', requestSchema: 'Request', responseSchema: 'Response', status: '201' }],
    });
    assertPartial(document, {
      paths: { '/messages': { post: { requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Request' } } } } } } },
    }, false);
    assertPartial(generateOpenApi(emptyOpenApi()), { openapi: '3.1.0', paths: {} }, false);
  });

  it('imports oddsschema OpenAPI metadata, operations, parameters and component schemas', () => {
    const yaml = readFileSync(resolve(process.cwd(), 'public', 'schemas', 'oddsschema.yml'), 'utf8');
    const bench = createWorkbench('yaml', 'odds', 'oddsschema.yml');
    bench.entries['schema-sculptor-schema'] = JSON.stringify(parseMarkup(yaml, 'yaml'));
    const imported = importOpenApiDocument(bench);
    if (!imported) throw new Error('Expected oddsschema.yml to be recognized as an OpenAPI document.');

    assertPartial(imported, {
      title: 'The Odds API', apiVersion: '4', server: 'https://api.the-odds-api.com',
    }, false);
    assertLength(imported.source.proposals, 11, false);
    assertLength(Object.keys(imported.source.schemas), 21, false);
    assertPartial(imported.source.proposals[0], {
      method: 'get', path: '/v4/sports', responseArray: true,
      parameters: [
        { name: 'apiKey', in: 'query', required: true },
        { name: 'all', in: 'query', required: false },
      ],
    }, false);
    const responseSchema = imported.source.proposals[0].responseSchema;
    const responseSchemaValue = imported.source.schemas[responseSchema];
    if (typeof responseSchemaValue === 'boolean') throw new Error('Expected an object response schema.');
    assertEqual(responseSchemaValue.type, 'object', false, false);
    assertContains(imported.source.diagnostics.join(' '), 'non-success responses');
    const output = generateOpenApi({
      ...emptyOpenApi(), title: imported.title, apiVersion: imported.apiVersion, server: imported.server,
      description: imported.description, sources: [imported.source], endpoints: imported.source.proposals,
    });
    assertLength(Object.keys(output.paths as object), 11, false);
    assertPartial(output, {
      components: { schemas: { SportKey: { type: 'string' } } },
    }, false);
    const sportsOperation = (output.paths as Record<string, Record<string, { parameters: Array<{ name: string; in: string; required: boolean }> }>>)['/v4/sports'].get;
    assertEqual(sportsOperation.parameters.some(parameter =>
      parameter.name === 'apiKey' && parameter.in === 'query' && parameter.required), true, false, false);
    const officialSchema = JSON.parse(readFileSync(resolve(process.cwd(), 'public', 'schemas', 'openapi-3.1.schema.json'), 'utf8'), (_key, value) =>
      value?.$dynamicRef === '#meta' ? { $ref: '#/$defs/schema' } : value);
    const validator = new Ajv2020({ strict: false, allErrors: true });
    addFormats(validator);
    const validate = validator.compile(officialSchema);
    if (!validate(output)) throw new Error(JSON.stringify(validate.errors, null, 2));
  });

  it('normalizes legacy definitions, references, tuple arrays and dependencies without changing property names or example data', async () => {
    const bench = createWorkbench('json', 'json', 'Example');
    bench.entries['schema-sculptor-schema'] = JSON.stringify({
      $schema: 'http://json-schema.org/draft-07/schema#', type: 'object',
      definitions: { Value: { type: 'string' } },
      properties: {
        definitions: { type: 'string' }, $ref: { type: 'string' },
        item: { $ref: '#/definitions/Value' },
        tuple: { type: 'array', items: [{ type: 'string' }], additionalItems: false },
      },
      dependencies: { item: ['definitions'] }, examples: [{ $ref: 'literal-value', definitions: 1 }],
    });
    const source = await snapshotApiSource(bench);
    assertPartial(source.schemas.Example, {
      $defs: { Value: { type: 'string' } },
      properties: {
        definitions: { type: 'string' }, $ref: { type: 'string' },
        item: { $ref: '#/components/schemas/Example/$defs/Value' },
        tuple: { prefixItems: [{ type: 'string' }], items: false },
      },
      dependentRequired: { item: ['definitions'] }, examples: [{ $ref: 'literal-value', definitions: 1 }],
    }, false);
    assertThrows(() => generateOpenApi({ ...emptyOpenApi(), sources: [source] }), undefined, true);
  });

  it('infers YAML instance data only when requested and warns about sample limits', async () => {
    const bench = createWorkbench('yaml', 'yaml', 'Sample');
    bench.entries['schema-sculptor-instance-yaml'] = 'name: Alice\nactive: true';
    const source = await snapshotApiSource(bench, 'instance');
    assertPartial(source.schemas.Sample, { properties: { name: { type: 'string' }, active: { type: 'boolean' } } }, false);
    assertContains(source.diagnostics.join(' '), 'inferred');
  });

  it('represents XML samples explicitly as lossy JSON contracts including repeated elements and attributes', async () => {
    const bench = createWorkbench('xml', 'xml', 'People');
    bench.entries['schema-sculptor-instance-xml'] = '<people><person id="1"><name>A</name></person><person id="2"><name>B</name></person></people>';
    const source = await snapshotApiSource(bench, 'xml');
    assertPartial(source.schemas.People, {
      properties: { person: { type: 'array', items: { properties: { '@id': { type: 'string' }, name: { type: 'string' } } } } },
    }, false);
    assertContains(source.diagnostics.join(' '), 'not preserved');
    assertEqual(source.proposals, [], true, false);
    bench.entries['schema-sculptor-schema-xml'] = JSON.stringify(parseMarkup(
      '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="people" type="xs:string"/></xs:schema>', 'xml',
    ));
    assertThrows(() => generateOpenApi({ ...emptyOpenApi(), sources: [source] }), undefined, true);
  });

  each(it, [
    { path: 'relative' }, { path: '/bad path' }, { path: '/items/{id}/{id}' },
    { path: '/items/{id' }, { responseSchema: 'Missing' },
    { method: 'get' as const, requestSchema: 'Data' },
    { status: '204' as const, responseSchema: 'Data' },
  ])('rejects invalid endpoint configuration %#', update => {
    const source: ApiSource = { id: 's', workbenchId: 'b', name: 'Data', revision: '', format: 'schema', schemas: { Data: { type: 'string' } }, proposals: [], diagnostics: [] };
    assertThrows(() => generateOpenApi({
      ...emptyOpenApi(), sources: [source], endpoints: [{ ...newApiEndpoint(), ...update }],
    }), undefined, false);
  });

  it('rejects duplicate routes, inconsistent parameter names, operation IDs and schema names', async () => {
    const source = await snapshotApiSource(entityFixture());
    const endpoint = { ...newApiEndpoint(), operationId: 'getOne', path: '/items/{id}' };
    const definition = { ...emptyOpenApi(), endpoints: [endpoint, { ...endpoint, id: 'b' }] };
    assertThrows(() => generateOpenApi(definition), 'Duplicate endpoint', false);
    definition.endpoints[1] = { ...endpoint, path: '/other' };
    assertThrows(() => generateOpenApi(definition), 'Duplicate operation ID', false);
    definition.endpoints[1] = { ...endpoint, operationId: 'putOne', method: 'put', path: '/items/{name}' };
    assertThrows(() => generateOpenApi(definition), 'inconsistent parameter', false);
    assertThrows(() => generateOpenApi({ ...emptyOpenApi(), sources: [source, source] }), 'duplicated', false);
  });

  it('rejects invalid schemas and unresolved/external references before preview or export', async () => {
    const bench = createWorkbench('json', 'a', 'Data');
    for (const schema of [{ type: 'nonsense' }, { $ref: 'https://example.test/schema' }, { $ref: '#/definitions/Missing' },
      { type: 'object', properties: { default: { $ref: '#/definitions/Missing' } } }]) {
      bench.entries['schema-sculptor-schema'] = JSON.stringify(schema);
      const source = await snapshotApiSource(bench);
      assertThrows(() => generateOpenApi({ ...emptyOpenApi(), sources: [source] }), undefined, false);
    }
    assertThrows(() => generateOpenApi({ ...emptyOpenApi(), server: 'file:///secret' }), 'HTTP', false);
  });

  it('rejects unsupported scoped IDs, anchors and conflicting legacy maps rather than silently changing meaning', async () => {
    const bench = createWorkbench('json', 'a', 'Data');
    for (const schema of [
      { type: 'object', properties: { nested: { $id: 'nested', type: 'string' } } },
      { $anchor: 'root', type: 'string' }, { definitions: {}, $defs: {} },
      { dependencies: {}, dependentRequired: {} },
    ]) {
      bench.entries['schema-sculptor-schema'] = JSON.stringify(schema);
      await assertRejects(snapshotApiSource(bench), 'explicit');
    }
  });

  it('round-trips standalone workbenches, tracks dirty content and rejects malformed persisted state', () => {
    const bench = createWorkbench('openapi', 'api', 'API');
    assertEqual(parseOpenApi(bench.entries[OPENAPI_STORAGE_KEY]), emptyOpenApi(), true, false);
    const saved = bench.savedContent;
    bench.entries[OPENAPI_STORAGE_KEY] = JSON.stringify({ ...emptyOpenApi(), title: 'Updated' });
    assertEqual(contentFingerprint(bench), saved, false, true);
    assertEqual(importWorkbench(exportWorkbench(bench), 'copy').entries, bench.entries, true, false);
    assertThrows(() => parseOpenApi('{"version":2}'), 'unsupported', false);
  });
});
