import { describe, it } from 'node:test';
import { assertEqual } from '~/test/node-test-helpers';
import { schemaNodeDataToSchema } from '../schema-behaviors';

describe('schemaNodeDataToSchema property constraints', () => {
  it('serializes minProperties/maxProperties on object nodes', () => {
    const result = schemaNodeDataToSchema({
      id: '1',
      label: 'Root',
      type: 'object',
      minProperties: 1,
      maxProperties: 5,
    } as any);

    assertEqual((result as any).minProperties, 1, false, false);
    assertEqual((result as any).maxProperties, 5, false, false);
  });

  it('omits minProperties/maxProperties when undefined', () => {
    const result = schemaNodeDataToSchema({
      id: '1',
      label: 'Root',
      type: 'object',
    } as any);

    assertEqual((result as any).minProperties, undefined, false, false);
    assertEqual((result as any).maxProperties, undefined, false, false);
  });
});
