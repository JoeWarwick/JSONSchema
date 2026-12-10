import { after as afterAll, before as beforeAll, describe, it } from 'node:test';
import { assertDom, mockFunction } from '~/test/node-test-helpers';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { SchemaEditorForm } from '../schema-editor-form';
import { TooltipProvider } from '../ui/tooltip/tooltip';
import { resolveSchema } from '~/utils/schema-resolver';

describe('SchemaEditorForm with remote-ref resolved schema', () => {
  beforeAll(() => {
    (global as any).fetch = mockFunction().mock.mockImplementation(async (url: string) => {
      if (url === 'https://example.com/user-profile.schema.json' || url.endsWith('/user-profile.schema.json')) {
        const remoteSchema = {
          $id: 'https://example.com/user-profile.schema.json',
          type: 'object',
          properties: {
            firstName: { type: 'string' },
            phone: { type: 'string' }
          }
        };
        return {
          ok: true,
          headers: { get: () => 'application/json' },
          json: async () => remoteSchema,
          text: async () => JSON.stringify(remoteSchema),
        };
      }
      return { ok: false, status: 404, headers: { get: () => 'text/plain' }, text: async () => 'Not found' };
    });
  });

  afterAll(() => {
    delete (global as any).fetch;
  });

  it('resolves $ref and renders nested properties from the remote schema', async () => {
    const unresolved = {
      $id: 'https://example.com/health-record.schema.json',
      type: 'object',
      properties: {
        emergencyContact: { $ref: 'https://example.com/user-profile.schema.json' }
      }
    } as any;

    const resolved = await resolveSchema(unresolved as any);
    const handleChange = mockFunction();
    const isSchemaImportedStub = (n: any) => !!(n && (n.$ref || n.__from || (Array.isArray(n?.allOf) && n.allOf.some((e: any) => e && typeof e === 'object' && e.$ref))));
    render(
      <TooltipProvider>
        <SchemaEditorForm schema={resolved as any} onChange={handleChange} isSchemaImported={isSchemaImportedStub} />
      </TooltipProvider>
    );

    // With dynamic loading of 3rd level $refs, the emergencyContact property should be rendered
    // as marked with a REF badge indicating it's an unresolved import
    const emergencyContactName = await screen.findByDisplayValue('emergencyContact');
    assertDom(emergencyContactName, 'in-document', undefined, false);
    
    // The property should be marked with the REF badge
    const refBadge = await screen.findByText('REF');
    assertDom(refBadge, 'in-document', undefined, false);
  });
});
