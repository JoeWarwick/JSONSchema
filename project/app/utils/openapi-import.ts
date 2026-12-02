import { z } from 'zod';
import type { WorkbenchDocument } from '../state/workspace';
import { componentName, newApiEndpoint, type ApiEndpoint, type ApiSchema, type ApiSource } from './openapi';
import { apiSourceRevision } from './openapi-source';

const httpMethods = ['get', 'post', 'put', 'patch', 'delete'] as const;
const documentShape = z.object({
  openapi: z.string(),
  info: z.object({ title: z.string(), version: z.string(), description: z.string().optional() }),
  servers: z.array(z.object({ url: z.string() })).optional(),
  paths: z.record(z.string(), z.unknown()),
  components: z.object({
    schemas: z.record(z.string(), z.unknown()).optional(),
    securitySchemes: z.record(z.string(), z.unknown()).optional(),
  }).optional(),
});

export interface ImportedOpenApiDocument {
  source: ApiSource;
  title: string;
  apiVersion: string;
  description: string;
  server: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function pointerToken(value: string): string {
  return decodeURIComponent(value.replace(/~1/g, '/').replace(/~0/g, '~'));
}

export function importOpenApiDocument(bench: WorkbenchDocument): ImportedOpenApiDocument | null {
  if (bench.kind === 'xml' || bench.kind === 'erd' || bench.kind === 'transform' || bench.kind === 'openapi') return null;
  const raw = bench.entries['schema-sculptor-schema'];
  if (!raw) return null;
  const value: unknown = JSON.parse(raw);
  if (!isRecord(value) || !Object.hasOwn(value, 'openapi')) return null;

  const parsed = documentShape.safeParse(value);
  if (!parsed.success) throw new Error('Invalid OpenAPI document: expected a version, info object and paths map.');
  const document = parsed.data;
  if (!/^3\.(0|1)\.\d+(?:[-+].*)?$/.test(document.openapi)) {
    throw new Error(`Unsupported OpenAPI version "${document.openapi}". Import OpenAPI 3.0 or 3.1 documents.`);
  }

  const diagnostics: string[] = [];
  const schemas: Record<string, ApiSchema> = {};
  const originalNames = Object.keys(document.components?.schemas ?? {});
  const schemaNames = new Map(originalNames.map(name => [name, componentName(name)]));
  if (new Set(schemaNames.values()).size !== schemaNames.size) {
    throw new Error('OpenAPI schema names collide after conversion to component names. Rename the conflicting schemas before import.');
  }

  const schemaMaps = new Set(['properties', 'patternProperties', '$defs', 'definitions', 'dependentSchemas']);
  const schemaSingles = new Set([
    'items', 'additionalItems', 'additionalProperties', 'contains', 'not', 'if', 'then', 'else',
    'propertyNames', 'unevaluatedProperties', 'unevaluatedItems', 'contentSchema',
  ]);
  const schemaArrays = new Set(['allOf', 'anyOf', 'oneOf', 'prefixItems']);
  const normalizeSchema = (schema: unknown, owner: string): unknown => {
    if (Array.isArray(schema)) return schema.map(item => normalizeSchema(item, owner));
    if (!isRecord(schema)) return schema;
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(schema)) {
      if (key === 'nullable') continue;
      if (key === '$ref' && typeof item === 'string') {
        if (!item.startsWith('#/components/schemas/')) {
          throw new Error(`${owner}: unsupported schema reference "${item}". Import referenced schemas into the document first.`);
        }
        const parts = item.slice(2).split('/');
        const originalName = pointerToken(parts[2] ?? '');
        const mappedName = schemaNames.get(originalName);
        if (!mappedName) throw new Error(`${owner}: unresolved schema reference "${item}".`);
        result[key] = `#/components/schemas/${mappedName}${parts.length > 3 ? `/${parts.slice(3).join('/')}` : ''}`;
      } else if (schemaMaps.has(key) && isRecord(item)) {
        result[key] = Object.fromEntries(Object.entries(item).map(([name, value]) => [name, normalizeSchema(value, owner)]));
      } else if (schemaSingles.has(key)) {
        result[key] = normalizeSchema(item, owner);
      } else if (schemaArrays.has(key) && Array.isArray(item)) {
        result[key] = item.map(value => normalizeSchema(value, owner));
      } else if (key === 'dependencies' && isRecord(item)) {
        result[key] = Object.fromEntries(Object.entries(item).map(([name, value]) =>
          [name, Array.isArray(value) ? value : normalizeSchema(value, owner)]));
      } else {
        result[key] = item;
      }
    }

    if (schema.nullable === true) {
      if (typeof schema.type === 'string') result.type = [...new Set([schema.type, 'null'])];
      else if (Array.isArray(schema.type)) result.type = [...new Set([...schema.type, 'null'])];
      else if (typeof schema.$ref === 'string') {
        const ref = result.$ref;
        delete result.$ref;
        result.anyOf = [{ $ref: ref }, { type: 'null' }];
      }
    }
    return result;
  };

  for (const [name, schema] of Object.entries(document.components?.schemas ?? {})) {
    const normalized = normalizeSchema(schema, name);
    if (!(typeof normalized === 'boolean' || isRecord(normalized))) {
      throw new Error(`${name}: OpenAPI component schema must be an object or boolean.`);
    }
    schemas[schemaNames.get(name)!] = normalized as ApiSchema;
  }

  const uniqueName = (suggested: string): string => {
    const base = componentName(suggested);
    let name = base;
    let suffix = 2;
    while (Object.hasOwn(schemas, name)) name = `${base}_${suffix++}`;
    return name;
  };
  const toComponent = (schema: unknown, suggested: string): { name: string; array: boolean } => {
    if (isRecord(schema) && typeof schema.$ref === 'string') {
      const ref = schema.$ref;
      const parts = ref.startsWith('#/components/schemas/') ? ref.slice(2).split('/') : [];
      const referenced = schemaNames.get(pointerToken(parts[2] ?? ''));
      if (referenced && parts.length === 3 && !schema.nullable) return { name: referenced, array: false };
    }
    if (isRecord(schema) && schema.type === 'array' && isRecord(schema.items)) {
      const item = schema.items;
      if (typeof item.$ref === 'string') {
        const parts = item.$ref.startsWith('#/components/schemas/') ? item.$ref.slice(2).split('/') : [];
        const referenced = schemaNames.get(pointerToken(parts[2] ?? ''));
        if (referenced && parts.length === 3 && !item.nullable) return { name: referenced, array: true };
      }
      const name = uniqueName(suggested);
      const normalized = normalizeSchema(item, name);
      if (!(typeof normalized === 'boolean' || isRecord(normalized))) throw new Error(`${name}: inline schema must be an object or boolean.`);
      schemas[name] = normalized as ApiSchema;
      return { name, array: true };
    }
    const name = uniqueName(suggested);
    const normalized = normalizeSchema(schema, name);
    if (!(typeof normalized === 'boolean' || isRecord(normalized))) throw new Error(`${name}: inline schema must be an object or boolean.`);
    schemas[name] = normalized as ApiSchema;
    return { name, array: false };
  };

  const proposals: ApiEndpoint[] = [];
  const contentSchema = (value: unknown): unknown => {
    if (!isRecord(value) || !isRecord(value.content)) return undefined;
    const mediaTypes = Object.keys(value.content);
    const mediaType = mediaTypes.find(type => type === 'application/json')
      ?? mediaTypes.find(type => /^application\/[^/]+\+json$/i.test(type));
    if (!mediaType && mediaTypes.length) diagnostics.push('A non-JSON request/response body was not imported.');
    const media = mediaType ? value.content[mediaType] : undefined;
    return isRecord(media) ? media.schema : undefined;
  };

  for (const [path, pathItemValue] of Object.entries(document.paths)) {
    if (!isRecord(pathItemValue)) continue;
    if (pathItemValue.servers) diagnostics.push('Path-level server overrides are not represented; the first document server is used.');
    const inherited = Array.isArray(pathItemValue.parameters) ? pathItemValue.parameters : [];
    for (const [method, operationValue] of Object.entries(pathItemValue)) {
      if (!(httpMethods as readonly string[]).includes(method) || !isRecord(operationValue)) continue;
      const operation = operationValue;
      const endpoint = newApiEndpoint();
      endpoint.method = method as ApiEndpoint['method'];
      endpoint.path = path;
      endpoint.operationId = typeof operation.operationId === 'string' ? operation.operationId : '';
      endpoint.summary = typeof operation.summary === 'string' ? operation.summary : '';
      endpoint.description = typeof operation.description === 'string' ? operation.description : undefined;
      endpoint.tags = Array.isArray(operation.tags) ? operation.tags.filter((tag): tag is string => typeof tag === 'string') : undefined;
      endpoint.deprecated = operation.deprecated === true;

      const parameterMap = new Map<string, Record<string, unknown>>();
      for (const parameter of [...inherited, ...(Array.isArray(operation.parameters) ? operation.parameters : [])]) {
        if (!isRecord(parameter) || typeof parameter.name !== 'string'
          || !['path', 'query', 'header', 'cookie'].includes(String(parameter.in))) continue;
        parameterMap.set(`${parameter.in}:${parameter.name}`, parameter);
      }
      endpoint.parameters = [...parameterMap.values()].flatMap(parameter => {
        const location = parameter.in as NonNullable<ApiEndpoint['parameters'][number]['in']>;
        if (!isRecord(parameter.schema)) return [];
        const normalized = normalizeSchema(parameter.schema, `${path} ${method} parameter ${parameter.name}`);
        if (!isRecord(normalized) && typeof normalized !== 'boolean') return [];
        return [{
          name: parameter.name as string,
          in: location,
          required: parameter.required === true || location === 'path',
          schema: normalized as ApiSchema,
          ...(typeof parameter.description === 'string' ? { description: parameter.description } : {}),
          ...(typeof parameter.style === 'string' ? { style: parameter.style } : {}),
          ...(typeof parameter.explode === 'boolean' ? { explode: parameter.explode } : {}),
          ...(typeof parameter.allowReserved === 'boolean' ? { allowReserved: parameter.allowReserved } : {}),
        }];
      });

      const requestSchema = contentSchema(operation.requestBody);
      if (requestSchema !== undefined) {
        if (['get', 'delete'].includes(method)) {
          diagnostics.push(`${method.toUpperCase()} ${path}: request body is not supported by this editor and was not imported.`);
        } else {
          const binding = toComponent(requestSchema, `${endpoint.operationId || method}_${path}_Request`);
          endpoint.requestSchema = binding.name;
          endpoint.requestRequired = !isRecord(operation.requestBody) || operation.requestBody.required !== false;
        }
      }

      const responses = isRecord(operation.responses) ? operation.responses : {};
      const successResponses = Object.entries(responses).filter(([status]) => /^\d{3}$/.test(status) && status.startsWith('2'))
        .sort(([left], [right]) => Number(left) - Number(right));
      const [successCode, successResponse] = successResponses[0] ?? [];
      if (successCode && isRecord(successResponse)) {
        endpoint.status = successCode === '201' || successCode === '204' ? successCode : '200';
        if (!['200', '201', '204'].includes(successCode)) {
          diagnostics.push(`${method.toUpperCase()} ${path}: success status ${successCode} is represented as 200.`);
        }
        endpoint.responseDescription = typeof successResponse.description === 'string' ? successResponse.description : undefined;
        const responseSchema = contentSchema(successResponse);
        if (responseSchema !== undefined && endpoint.status !== '204') {
          const binding = toComponent(responseSchema, `${endpoint.operationId || method}_${path}_Response`);
          endpoint.responseSchema = binding.name;
          endpoint.responseArray = binding.array;
        }
      }
      if (Object.keys(responses).some(status => !status.startsWith('2'))) {
        diagnostics.push(`${method.toUpperCase()} ${path}: non-success responses are not represented in this editor.`);
      }
      if (!successCode) diagnostics.push(`${method.toUpperCase()} ${path}: no 2xx response was found; a default 200 response is generated.`);
      proposals.push(endpoint);
    }
  }

  if (!proposals.length) throw new Error('OpenAPI document contains no supported HTTP operations.');
  if (Object.keys(schemas).length === 0) diagnostics.push('The OpenAPI document contains no reusable component schemas.');
  if ((document.components?.securitySchemes && Object.keys(document.components.securitySchemes).length > 0)
    || (Array.isArray(value.security) && value.security.length > 0)) {
    diagnostics.push('OpenAPI security schemes and requirements are not represented in this editor.');
  }

  const source: ApiSource = {
    id: crypto.randomUUID(), workbenchId: bench.id, name: bench.name, revision: apiSourceRevision(bench),
    format: 'schema', schemas, proposals, diagnostics: [...new Set(diagnostics)],
  };
  return {
    source,
    title: document.info.title,
    apiVersion: document.info.version,
    description: document.info.description ?? '',
    server: document.servers?.[0]?.url ?? '',
  };
}
