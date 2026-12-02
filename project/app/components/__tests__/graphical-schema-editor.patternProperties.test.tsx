import { describe, it } from 'node:test';
import { assertBoolean, assertComparison, assertContains, assertDom } from '~/test/node-test-helpers';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { GraphicalSchemaEditor } from '../graphical-schema-editor';

describe('GraphicalSchemaEditor - patternProperties support', () => {
  it('renders pattern property nodes and round-trips edits to schema.patternProperties', async () => {
    const testSchema = {
      type: 'object',
      properties: {
        jobs: {
          type: 'object',
          patternProperties: {
            '^job_': {
              type: 'object',
              properties: {
                step: { type: 'string' }
              }
            }
          }
        }
      }
    } as any;

    let latestSchema = testSchema;
    const handleChange = (s: any) => { latestSchema = s; };

    render(<GraphicalSchemaEditor schema={testSchema} onChange={handleChange} />);

    // The pattern node should appear with a concise label 'pattern'
    const patternNodes = await screen.findAllByText((content) => typeof content === 'string' && content.trim().toLowerCase() === 'pattern');
    assertComparison(patternNodes.length, 0, '>', false);
    const patternNode = patternNodes.find(n => n.closest('[data-testid^="rf__node-"]')) || patternNodes[0];

    // Select the pattern node to open the editor
    fireEvent.click(patternNode);

    // The Pattern Key editor should be shown
    const patternKeyInput = await screen.findByLabelText('Pattern Key');
    assertDom(patternKeyInput, 'in-document', undefined, false);

    // Change the pattern key to an invalid value and blur -> should show validation and NOT update schema
    fireEvent.change(patternKeyInput, { target: { value: '(' } });
    fireEvent.blur(patternKeyInput);
    const errorMsg = await screen.findByText('Invalid regular expression');
    assertDom(errorMsg, 'in-document', undefined, false);

    // Schema should still contain the original pattern key
    assertContains(Object.keys(latestSchema.properties.jobs.patternProperties), '^job_');

    // Add an explicit test: invalid edit should NOT mutate the schema and should show helper text
    // Change to an invalid pattern and blur
    fireEvent.change(patternKeyInput, { target: { value: '(' } });
    fireEvent.blur(patternKeyInput);

    // The UI should show the validation error and helper text
    assertDom(await screen.findByText('Invalid regular expression'), 'in-document', undefined, false);
    assertDom(await screen.findByText('Pattern not saved until valid'), 'in-document', undefined, false);

    // Schema should still contain the original pattern key (no mutation)
    assertContains(Object.keys(latestSchema.properties.jobs.patternProperties), '^job_');

    // Now enter a valid value and blur - schema should update
    fireEvent.change(patternKeyInput, { target: { value: '^jobX_' } });
    fireEvent.blur(patternKeyInput);
    await waitFor(() => {
      const jobProps = latestSchema?.properties?.jobs || {};
      assertBoolean(jobProps.patternProperties !== undefined, true, false);
      assertContains(Object.keys(jobProps.patternProperties), '^jobX_');
      assertContains(Object.keys(jobProps.patternProperties), '^job_', true);
    });
  });

  it('disables Add Property in context menu when additionalProperties is false and no patternProperties', async () => {
    const testSchema = {
      type: 'object',
      properties: {
        jobs: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        }
      }
    } as any;

    render(<GraphicalSchemaEditor schema={testSchema} onChange={() => {}} />);

    // Right-click the 'jobs' node to open context menu
    const jobsNode = await screen.findByText('jobs');
    fireEvent.contextMenu(jobsNode);

    const addPropertyItem = await screen.findByRole('button', { name: 'Add Property' });
    assertDom(addPropertyItem, 'disabled', undefined, false);
  });
});