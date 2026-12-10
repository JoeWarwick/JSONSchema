import { describe, it } from 'node:test';
import { assertBoolean, assertComparison, assertContains } from '~/test/node-test-helpers';
import { initialSchemaState, getResolvedSource, type Schema } from "./schemaReducer";

describe("Full workflow: Load, Hydrate, Download, Reload with ref button", () => {
  // Minimal workflow schema with definitions
  const simpleWorkflowSchema: Schema = {
    type: "object",
    properties: {
      name: { type: "string" },
      jobs: { type: "object", additionalProperties: true },
    },
    $defs: {
      job: {
        type: "object",
        properties: {
          name: { type: "string" },
          steps: { type: "array", items: { type: "object" } },
        },
      },
      step: {
        type: "object",
        properties: {
          run: { type: "string" },
        },
      },
    },
  } as any;

  it("should preserve $defs through full workflow", () => {
    const state = {
      ...initialSchemaState(simpleWorkflowSchema),
    };

    const exported = getResolvedSource(state);
    assertBoolean(exported !== undefined, true, false);
    assertBoolean((exported as any).$defs !== undefined, true, false);
    assertBoolean((exported as any).$defs?.job !== undefined, true, false);
    assertBoolean((exported as any).$defs?.step !== undefined, true, false);

    const defNames = Object.keys((exported as any).$defs || {});
    assertComparison(defNames.length, 0, '>', false);
    assertContains(defNames, "job");
  });

  it("should maintain defs through 3 download cycles", () => {
    let current = simpleWorkflowSchema;

    for (let i = 0; i < 3; i++) {
      const state = {
        ...initialSchemaState(current),
      };

      const exported = getResolvedSource(state);

      assertBoolean(exported !== undefined, true, false);
      assertBoolean((exported as any).$defs !== undefined, true, false);
      assertComparison(Object.keys((exported as any).$defs || {}).length, 0, '>', false);

      current = exported!;
    }

    assertBoolean((current as any).$defs?.job !== undefined, true, false);
    assertBoolean((current as any).$defs?.step !== undefined, true, false);
  });

  it("should preserve nested ref structures", () => {
    const nestedSchema: Schema = {
      type: "object",
      properties: {
        config: { type: "object" },
      },
      $defs: {
        config: {
          type: "object",
          properties: {
            items: { type: "array", items: { type: "object" } },
          },
        },
        item: {
          type: "object",
          properties: {
            name: { type: "string" },
          },
        },
      },
    } as any;

    const state = {
      ...initialSchemaState(nestedSchema),
    };

    const exported = getResolvedSource(state);

    assertBoolean(exported !== undefined, true, false);
    assertBoolean((exported as any).$defs !== undefined, true, false);
    assertBoolean((exported as any).$defs?.config !== undefined, true, false);
    assertBoolean((exported as any).$defs?.item !== undefined, true, false);
  });
});
