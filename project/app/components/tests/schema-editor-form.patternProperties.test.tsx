import { describe, it } from 'node:test';
import { assertBoolean, assertContains, assertDom } from '~/test/node-test-helpers';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SchemaEditorForm } from '../schema-editor-form';
import { TooltipProvider } from '../ui/tooltip/tooltip';

describe('SchemaEditorForm - patternProperties editor', () => {
  it('validates pattern key and renames pattern property on valid input', async () => {
    const testSchema = {
      type: 'object',
      properties: {},
      patternProperties: {
        '^job_': { type: 'object', properties: { step: { type: 'string' } } }
      }
    } as any;

    let latest: any = testSchema;
    const handleChange = (s: any) => { latest = s; };

    render(
      <TooltipProvider>
        <SchemaEditorForm schema={testSchema} onChange={handleChange} />
      </TooltipProvider>
    );

    // The pattern key input should be present
    const keyInput = await screen.findByLabelText('pattern-key-^job_');
    assertDom(keyInput, 'in-document', undefined, false);

    // Enter invalid regex
    fireEvent.change(keyInput, { target: { value: '(' } });
    fireEvent.blur(keyInput);
    const err = await screen.findByText('Invalid regular expression');
    assertDom(err, 'in-document', undefined, false);

    // Schema should still have original key
    assertContains(Object.keys(latest.patternProperties), '^job_');

    // Enter valid regex and blur
    fireEvent.change(keyInput, { target: { value: '^jobX_' } });
    fireEvent.blur(keyInput);

    await waitFor(() => {
      assertBoolean(latest.patternProperties !== undefined, true, false);
      assertContains(Object.keys(latest.patternProperties), '^jobX_');
      assertContains(Object.keys(latest.patternProperties), '^job_', true);
    });
  });
});