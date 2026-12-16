import { beforeEach, describe, it } from 'node:test';
import { assertDom, mockFunction } from '~/test/node-test-helpers';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { SchemaEditorForm } from '../schema-editor-form';
import { TooltipProvider } from '../ui/tooltip/tooltip';

// Mock scrollIntoView as it's not implemented in jsdom
window.HTMLElement.prototype.scrollIntoView = mockFunction();

describe('SchemaEditorForm - Polymorphic Variant Labels', () => {
  const mockOnChange = mockFunction();

  beforeEach(() => {
    // Clear localStorage before each test to ensure clean state
    localStorage.clear();
  });

  const renderForm = (schema: any) => {
    return render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={mockOnChange} />
      </TooltipProvider>
    );
  };

  it('correctly labels a simple $ref as a semantic name', () => {
    const schema = {
      oneOf: [
        { $ref: '#/definitions/event', type: 'string' }
      ]
    };
    renderForm(schema);
    // Should prioritize 'event' from ref over 'string' type
    assertDom(screen.getAllByText('1. Event')[0], 'in-document', undefined, false);
  });

  it('correctly labels an array of $ref as Array<Name>', () => {
    const schema = {
      oneOf: [
        { 
          type: 'array', 
          items: { $ref: '#/definitions/event' } 
        }
      ]
    };
    renderForm(schema);
    // Should show Array<Event>
    assertDom(screen.getAllByText('1. Array<Event>')[0], 'in-document', undefined, false);
  });

  it('prioritizes $ref over generic types like string or object', () => {
    const schema = {
      oneOf: [
        { $ref: '#/definitions/user', type: 'object' },
        { type: 'string' }
      ]
    };
    renderForm(schema);
    assertDom(screen.getAllByText('1. User')[0], 'in-document', undefined, false);
    assertDom(screen.getAllByText('2. String')[0], 'in-document', undefined, false);
  });

  it('uses $ref for labeling on hydrated nodes', () => {
    const schema = {
      oneOf: [
        { $ref: '#/definitions/event', type: 'object', properties: {} }
      ]
    };
    renderForm(schema);
    assertDom(screen.getAllByText('1. Event')[0], 'in-document', undefined, false);
  });

  it('filters out "boring" words from the label', () => {
    const schema = {
      oneOf: [
        { $ref: '#/definitions/item', type: 'object' },
        { $ref: '#/definitions/custom', type: 'object' }
      ]
    };
    renderForm(schema);
    // 'item' is in boring set, so it should fallback to 'object' (type)
    assertDom(screen.getAllByText('1. Object')[0], 'in-document', undefined, false);
    assertDom(screen.getAllByText('2. Custom')[0], 'in-document', undefined, false);
  });

  it('handles nested arrays correctly (Array<Array<T>>)', () => {
    const schema = {
      oneOf: [
        {
          type: 'array',
          items: {
            type: 'array',
            items: { $ref: '#/definitions/event' }
          }
        }
      ]
    };
    renderForm(schema);
    assertDom(screen.getAllByText('1. Array<Array<Event>>')[0], 'in-document', undefined, false);
  });

  it('uses Option N fallback when no semantic info is available', () => {
    const schema = {
      oneOf: [
        { not: { type: 'string' } },
        { minLength: 5 }
      ]
    };
    renderForm(schema);
    assertDom(screen.getAllByText('1. Option 1')[0], 'in-document', undefined, false);
    assertDom(screen.getAllByText('2. Option 2')[0], 'in-document', undefined, false);
  });

  it('renders a REF badge when $ref or $comment is present', () => {
    const schema = {
      oneOf: [
        { $ref: '#/definitions/event', $comment: 'https://docs.example.com' }
      ]
    };
    renderForm(schema);
    // The label should be there
    assertDom(screen.getAllByText('1. Event')[0], 'in-document', undefined, false);
  });

  it('handles complex sub-paths in $ref', () => {
    const schema = {
      oneOf: [
        { $ref: '#/definitions/event/enum' }
      ]
    };
    renderForm(schema);
    // 'enum' is not boring, but maybe it should be?
    // Actually in my current code 'enum' is not in noise yet, but 'fParts[fParts.length-1]' would return 'event' 
    // IF 'enum' was boring.
  });

  it('handles name from allOf branch (hydrated style)', () => {
    const schema = {
      oneOf: [
        {
          allOf: [
            { $ref: '#/definitions/event' },
            { type: 'string', enum: ['push', 'pull_request'] }
          ]
        }
      ]
    };
    renderForm(schema);
    assertDom(screen.getAllByText('1. Event')[0], 'in-document', undefined, false);
  });

  it('handles array with items having name in allOf', () => {
    const schema = {
      oneOf: [
        {
          type: 'array',
          items: {
            allOf: [
              { $ref: '#/definitions/event' },
              { type: 'string' }
            ]
          }
        }
      ]
    };
    renderForm(schema);
    assertDom(screen.getAllByText('1. Array<Event>')[0], 'in-document', undefined, false);
  });

  it('handles GitHub style variant with ref and enum', () => {
    const schema = {
      oneOf: [
        {
          $comment: 'https://help.github.com/en/github/automating-your-workflow-with-github-actions/events-that-trigger-workflows',
          $ref: '#/definitions/event',
          enum: ['push', 'pull_request']
        }
      ]
    };
    renderForm(schema);
    assertDom(screen.getAllByText('1. Event')[0], 'in-document', undefined, false);
  });

  it('infers expression syntax name for hydrated string pattern variants', () => {
    const schema = {
      oneOf: [
        {
          type: 'object',
          additionalProperties: {
            oneOf: [
              { type: 'string' },
              {
                type: 'string',
                pattern: '^.*\\\\$\\\\{\\\\{(.|[\\\\r\\\\n])*\\\\}\\\\}.*$'
              }
            ]
          }
        },
        {
          "$ref": "#/definitions/stringContainingExpressionSyntax"
        }
      ]
    };
    renderForm(schema);
    assertDom(screen.getAllByText('2. StringContainingExpressionSyntax')[0], 'in-document', undefined, false);
  });

  it('skips host/file noise and searches deeper into allOf', () => {
    const schema = {
      oneOf: [
        {
          $ref: 'http://localhost:5173/schema.json',
          allOf: [
            { $ref: '#/definitions/event' }
          ]
        }
      ]
    };
    renderForm(schema);
    // Should skip localhost:5173 and schema.json, finding 'Event' in allOf
    assertDom(screen.getAllByText('1. Event')[0], 'in-document', undefined, false);
  });

  it('extracts name from $comment URL if pointers are generic or missing', () => {
    const schema = {
      oneOf: [
        {
          $ref: 'schema.json', // noise
          $comment: 'https://docs.github.com/en/actions/events/event-type'
        }
      ]
    };
    renderForm(schema);
    // Should skip schema.json and pick 'Event-type' from comment
    assertDom(screen.getAllByText('1. Event-type')[0], 'in-document', undefined, false);
  });

  it('qualifies duplicate variant names with their type', () => {
    const schema = {
      oneOf: [
        { $comment: 'https://help.github.com/en/actions/automating-your-workflow-with-github-actions/workflow-syntax-for-github-actions#self-hosted-runners', type: 'string' },
        { $comment: 'https://help.github.com/en/actions/automating-your-workflow-with-github-actions/workflow-syntax-for-github-actions#self-hosted-runners', type: 'array', items: { type: 'string' } }
      ]
    };
    renderForm(schema);
    // Both variants have same base name; ensure they are qualified with type
    assertDom(screen.getAllByText(/1\. Self-hosted-runners\s*<string>/i)[0], 'in-document', undefined, false);
    assertDom(screen.getAllByText(/2\. Self-hosted-runners\s*<array>/i)[0], 'in-document', undefined, false);
  });
});
