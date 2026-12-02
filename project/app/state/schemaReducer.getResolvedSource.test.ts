import { describe, it } from 'node:test';
import { assertBoolean, assertContains, assertEqual } from '~/test/node-test-helpers';
import { getResolvedSource, initialSchemaState, type Schema } from "./schemaReducer";
import fs from 'fs';
import path from 'path';

describe("schemaReducer getResolvedSource - $defs preservation", () => {
  const sourceWithDefs: Schema = {
    $id: "https://example.com/schema.json",
    type: "object",
    properties: {
      name: { type: "string" },
      address: { $ref: "#/$defs/address" },
    },
    $defs: {
      address: {
        type: "object",
        properties: {
          street: { type: "string" },
          city: { type: "string" },
        },
      },
    },
  } as any;

  const resolvedCacheWithoutDefs: Schema = {
    type: "object",
    properties: {
      name: { type: "string" },
      address: {
        type: "object",
        properties: {
          street: { type: "string" },
          city: { type: "string" },
        },
      },
    },
  } as any;

  it("should preserve $defs from source when resolvedCache doesn't have them", () => {
    const state = {
      ...initialSchemaState(sourceWithDefs),
      resolvedCache: resolvedCacheWithoutDefs,
    };

    const result = getResolvedSource(state);

    assertBoolean(result !== undefined, true, false);
    assertBoolean((result as any).$defs !== undefined, true, false);
    assertBoolean((result as any).$defs?.address !== undefined, true, false);
    if (sourceWithDefs && typeof sourceWithDefs === 'object' && sourceWithDefs.$defs) {
      assertEqual((result as any).$defs?.address, (sourceWithDefs as any).$defs?.address, true, false);
    }
  });

  it("should not overwrite $defs if they already exist in resolved cache", () => {
    const resolvedWithDefs = {
      ...resolvedCacheWithoutDefs,
      $defs: {
        address: {
          type: "object",
          properties: {
            street: { type: "string" },
          },
        },
      },
    } as any;

    const state = {
      ...initialSchemaState(sourceWithDefs),
      resolvedCache: resolvedWithDefs,
    };

    const result = getResolvedSource(state);

    assertBoolean(result !== undefined, true, false);
    assertBoolean((result as any).$defs !== undefined, true, false);
    assertEqual((result as any).$defs?.address?.properties, {
      street: { type: "string" },
    }, true, false);
  });

  it("should handle missing source gracefully", () => {
    const state = {
      ...initialSchemaState(sourceWithDefs),
      source: null as any,
      resolvedCache: resolvedCacheWithoutDefs,
    };

    const result = getResolvedSource(state);

    assertBoolean(result !== undefined, true, false);
    assertEqual((result as any).$defs, undefined, false, false);
  });

  it("should inline definitions when exporting for download", () => {
    const stateWithComplexDefs: Schema = {
      $id: "https://example.com/schema.json",
      type: "object",
      properties: {
        homeAddress: { $ref: "#/$defs/address" },
        workAddress: { $ref: "#/$defs/address" },
      },
      $defs: {
        address: {
          type: "object",
          properties: {
            street: { type: "string" },
            city: { type: "string" },
            zip: { type: "string" },
          },
        },
      },
    } as any;

    const resolvedWithInline: Schema = {
      type: "object",
      properties: {
        homeAddress: {
          type: "object",
          properties: {
            street: { type: "string" },
            city: { type: "string" },
            zip: { type: "string" },
          },
        },
        workAddress: {
          type: "object",
          properties: {
            street: { type: "string" },
            city: { type: "string" },
            zip: { type: "string" },
          },
        },
      },
    } as any;

    const state = {
      ...initialSchemaState(stateWithComplexDefs),
      resolvedCache: resolvedWithInline,
    };

    const result = getResolvedSource(state);

    assertBoolean(result !== undefined, true, false);
    assertBoolean((result as any).$defs !== undefined, true, false);
    assertBoolean((result as any).$defs?.address !== undefined, true, false);

    assertBoolean((result as any)?.properties?.homeAddress !== undefined, true, false);
    assertEqual((result as any)?.properties?.homeAddress.type, "object", false, false);
  });

  it("should fail if $defs are lost during export", () => {
    const state = {
      ...initialSchemaState(sourceWithDefs),
      resolvedCache: resolvedCacheWithoutDefs,
    };

    const result = getResolvedSource(state);

    assertBoolean(result !== undefined, true, false);
    assertBoolean((result as any).$defs, true, false);
    assertContains(Object.keys((result as any).$defs || {}), "address");
  });

  it("should preserve definitions from source when resolvedCache doesn't have them", () => {
    const sourceWithDefinitions: Schema = {
      $schema: "http://json-schema.org/draft-07/schema#",
      type: "object",
      properties: {
        concurrency: { $ref: "#/definitions/concurrency" },
      },
      definitions: {
        concurrency: {
          type: "object",
          properties: {
            group: { type: "string" },
          },
          required: ["group"],
        },
      },
    } as any;

    const resolvedWithoutDefinitions: Schema = {
      type: "object",
      properties: {
        concurrency: {
          type: "object",
          properties: {
            group: { type: "string" },
          },
        },
      },
    } as any;

    const state = {
      ...initialSchemaState(sourceWithDefinitions),
      resolvedCache: resolvedWithoutDefinitions,
    };

    const result = getResolvedSource(state) as any;

    assertBoolean(result !== undefined, true, false);
    assertBoolean(result.definitions !== undefined, true, false);
    assertBoolean(result.definitions?.concurrency !== undefined, true, false);
  });

  it("should preserve definitions for full schemastore workflow fixture", () => {
    const fixturePath = path.join(process.cwd(), 'app', 'test-fixtures', 'schemastore-workflow.json');
    const fullWorkflowSchema = JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as Schema;

    const state = {
      ...initialSchemaState(fullWorkflowSchema),
      resolvedCache: { type: 'object', properties: {} } as Schema,
    };

    const result = getResolvedSource(state) as any;

    assertBoolean(result !== undefined, true, false);
    assertBoolean(result.definitions !== undefined, true, false);
    assertBoolean(result.definitions?.architecture !== undefined, true, false);
    assertBoolean(result.definitions?.concurrency !== undefined, true, false);
  });
});
