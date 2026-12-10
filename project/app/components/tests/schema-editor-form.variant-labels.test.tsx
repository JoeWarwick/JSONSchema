import { describe, it } from 'node:test';
import { assertDom, mockFunction } from '~/test/node-test-helpers';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { SchemaEditorForm } from '../schema-editor-form';
import { TooltipProvider } from '../ui/tooltip/tooltip';

describe('SchemaEditorForm Polymorphic Labels', () => {
  const isSchemaImportedStub = (n: any) => !!(n && (n.$ref || n.__from || (Array.isArray(n?.allOf) && n.allOf.some((e: any) => e && typeof e === 'object' && e.$ref))));

  it('renders semantic labels from $ref for oneOf variants', async () => {
    const schema = {
      oneOf: [
        {
          $ref: '#/definitions/event',
          type: 'string', // even with type string, it should show 'Event'
          __from: '#/definitions/event' // simulating hydration provenance
        },
        {
          type: 'array',
          items: {
            $ref: '#/definitions/event',
            __from: '#/definitions/event'
          }
        }
      ]
    } as any;

    const handleChange = mockFunction();
    render(
      <TooltipProvider>
        <SchemaEditorForm 
          schema={schema} 
          onChange={handleChange} 
          isSchemaImported={isSchemaImportedStub} 
        />
      </TooltipProvider>
    );

    // Check for "1. Event"
    assertDom(screen.getAllByText('1. Event')[0], 'in-document', undefined, false);
    
    // Check for "2. Array<Event>"
    assertDom(screen.getAllByText('2. Array<Event>')[0], 'in-document', undefined, false);
  });

  it('renders labels from deep hydration provenance (__from)', async () => {
    const schema = {
      anyOf: [
        {
          // Fully hydrated but has provenance
          __from: 'https://github.com/schema.json#/definitions/architecture',
          type: 'string',
          enum: ['x64', 'ARM32']
        }
      ]
    } as any;

    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={mockFunction()} isSchemaImported={isSchemaImportedStub} />
      </TooltipProvider>
    );

    assertDom(screen.getAllByText('1. Architecture')[0], 'in-document', undefined, false);
  });

  it('ignores boring structural names and generic filenames', async () => {
    const schema = {
      oneOf: [
        {
          $ref: 'common.schema.json#/definitions/string', // 'string' is boring
          type: 'string'
        },
        {
          $ref: 'type.json', // 'type' is boring
          type: 'object'
        }
      ]
    } as any;

    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={mockFunction()} isSchemaImported={isSchemaImportedStub} />
      </TooltipProvider>
    );

    // Should fall back to Option labels if all parts are boring
    assertDom(screen.getAllByText('1. String')[0], 'in-document', undefined, false);
    assertDom(screen.getAllByText('2. Object')[0], 'in-document', undefined, false);
  });
});
