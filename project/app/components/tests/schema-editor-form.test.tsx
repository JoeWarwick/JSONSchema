import { beforeEach, describe, it } from 'node:test';
import { assertBoolean, assertCalled, assertComparison, assertDom, assertEqual, mockFunction } from '~/test/node-test-helpers';
import React from 'react';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { SchemaEditorForm } from '../schema-editor-form';
import { TooltipProvider } from "../ui/tooltip/tooltip";

describe('SchemaEditorForm UI', () => {
  beforeEach(() => {
    // Clear localStorage before each test to ensure clean state
    localStorage.clear();
  });

  it('renders the root type as object', async () => {
    // Resolved form of schema (4).json where top-level $ref -> $defs/order
    const resolvedSchema = {
      type: 'object',
      properties: {
        orderId: { type: 'string' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              price: { type: 'number', minimum: 0 }
            }
          }
        }
      }
    } as any;
    const handleChange = mockFunction();
    const isSchemaImportedStub = (n: any) => !!(n && (n.$ref || n.__from || (Array.isArray(n?.allOf) && n.allOf.some((e: any) => e.$ref))));
    render(
      <TooltipProvider>
        <SchemaEditorForm schema={resolvedSchema} onChange={handleChange} isSchemaImported={isSchemaImportedStub} />
      </TooltipProvider>
    );

    const objectButtons = await screen.findAllByRole('button', { name: /Object/i });
    // Root type button should be visible
    assertComparison(objectButtons.length, 0, '>', false);
    assertDom(objectButtons[0], 'in-document', undefined, false);
  });

  it('resolves $defs/$ref and renders root as object when given unresolved schema', async () => {
    const unresolved = {
      $id: 'https://example.com/ecommerce.schema.json',
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $ref: '#/$defs/order',
      $defs: {
        product: {
          $anchor: 'ProductSchema',
          type: 'object',
          properties: {
            name: { type: 'string' },
            price: { type: 'number', minimum: 0 }
          }
        },
        order: {
          $anchor: 'OrderSchema',
          type: 'object',
          properties: {
            orderId: { type: 'string' },
            items: { type: 'array', items: { $ref: '#ProductSchema' } }
          }
        }
      }
    } as any;

    // Use the same dereferencer the app uses if available
    let resolved: any = unresolved;
    try {
      const parser = await import('json-schema-ref-parser');
      resolved = await (parser as any).default.dereference(unresolved);
    } catch (_) {
      // ignore here; we'll fallback to hoist below
    }

    // If dereferencer did not produce a concrete root `type`, fall back to hoisting
    if (!resolved.type && typeof unresolved.$ref === 'string' && unresolved.$defs && unresolved.$ref.startsWith('#/$defs/')) {
      const key = unresolved.$ref.replace('#/$defs/', '');
      resolved = (unresolved.$defs as any)[key] || resolved;
    }

    const handleChange = mockFunction();
    const isSchemaImportedStub = (n: any) => !!(n && (n.$ref || n.__from || (Array.isArray(n?.allOf) && n.allOf.some((e: any) => e && typeof e === 'object' && e.$ref))));
    render(
      <TooltipProvider>
        <SchemaEditorForm schema={resolved} onChange={handleChange} isSchemaImported={isSchemaImportedStub} />
      </TooltipProvider>
    );

    const objectButtons = await screen.findAllByRole('button', { name: /Object/i });
    // Root type button should exist
    assertComparison(objectButtons.length, 0, '>', false);
    assertDom(objectButtons[0], 'in-document', undefined, false);
  });

  it('allows adding patternProperties when Strict mode (additionalProperties:false) is on and hides Add Property', async () => {
    const schema = { type: 'object', additionalProperties: false } as any;
    const handleChange = mockFunction();

    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={handleChange} />
      </TooltipProvider>
    );

    // Add Property should be hidden
    assertEqual(screen.queryByRole('button', { name: /Add Property/i }), null, false, false);

    // + pattern property should still be available
    const patternBtn = screen.getByRole('button', { name: /pattern property/i });
    assertDom(patternBtn, 'in-document', undefined, false);

    // Clicking it should call onChange and add patternProperties
    fireEvent.click(patternBtn);
    assertCalled(handleChange, false);
    const next = handleChange.mock.calls[0][0];
    assertBoolean(next.patternProperties !== undefined, true, false);
  });

  it('additionalProperties control supports boolean or schema and shows nested editor', async () => {
    const initial = { type: 'object' } as any;
    const calls: any[] = [];

    function Controlled() {
      const [s, setS] = React.useState(initial);
      return (
        <TooltipProvider>
          <SchemaEditorForm
            schema={s}
            onChange={(next) => { calls.push(next); setS(next); }}
          />
        </TooltipProvider>
      );
    }

    render(<Controlled />);

    // By default 'Allow extra properties' should be selected
    const allowRadio = screen.getByLabelText('additional-allow-root');
    const blockRadio = screen.getByLabelText('additional-block-root');
    const schemaRadio = screen.getByLabelText('additional-schema-root');
    assertDom(allowRadio, 'checked', undefined, false);
    assertDom(blockRadio, 'checked', undefined, true);
    assertDom(schemaRadio, 'checked', undefined, true);

    // Select 'Strict' -> additionalProperties: false
    fireEvent.click(blockRadio);
    assertEqual(calls[0].additionalProperties, false, false, false);

    // Select 'Apply schema to extras' -> additionalProperties becomes an object (no floating popover or inline editor automatically shown)
    fireEvent.click(schemaRadio);
    assertBoolean(calls[1].additionalProperties !== undefined, true, false);
    assertEqual(typeof calls[1].additionalProperties, 'object', false, false);

    // Choose 'Allow' explicitly -> additionalProperties becomes true
    fireEvent.click(allowRadio);
    assertEqual(calls[2].additionalProperties, true, false, false);
  });

  it('shows "+ default" add-button next to +format and +pattern for string nodes (when no enum)', async () => {
    const schema = { type: 'string' } as any;
    const handleChange = mockFunction();
    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={handleChange} />
      </TooltipProvider>
    );

    const formatBtn = screen.getByRole('button', { name: '+ format' });
    const patternBtn = screen.getByRole('button', { name: '+ pattern' });
    assertDom(formatBtn, 'in-document', undefined, false);
    assertDom(patternBtn, 'in-document', undefined, false);

    // + default should live in the same inlineAdd container as format/pattern for string nodes
    const parent = formatBtn.parentElement!;
    assertDom(within(parent).getByRole('button', { name: '+ default' }), 'in-document', undefined, false);
  });

  it('allows nested property nodes to collapse and expand independently', async () => {
    const schema = {
      type: 'object',
      properties: {
        parent: {
          type: 'object',
          properties: {
            child: {
              type: 'object',
              properties: {
                leaf: { type: 'string' }
              }
            }
          }
        }
      }
    } as any;

    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={() => {}} />
      </TooltipProvider>
    );

    const parentContainer = screen.getByTestId('prop-parent');
    fireEvent.click(within(parentContainer).getByRole('button', { name: /^Expand$/i }));

    const childContainer = await screen.findByTestId('prop-child');
    fireEvent.click(within(childContainer).getByRole('button', { name: /^Expand$/i }));

    await screen.findByTestId('prop-leaf');
    fireEvent.click(within(childContainer).getByRole('button', { name: /^Collapse$/i }));

    await waitFor(() => {
      assertDom(screen.queryByTestId('prop-leaf'), 'in-document', undefined, true);
    });
  });

  it('renders ref buttons in the type control row even when no local definitions exist', async () => {
    const schema = {
      type: 'object',
      properties: {
        child: { type: 'string' }
      }
    } as any;

    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={() => {}} />
      </TooltipProvider>
    );

    // Properties are collapsed by default, so expand to see ref buttons
    const expandButtons = screen.getAllByRole('button', { name: /^Expand/i });
    if (expandButtons.length > 0) {
      fireEvent.click(expandButtons[0]);
    }

    const refButtons = screen.getAllByRole('button', { name: /^ref/i });
    assertComparison(refButtons.length, 1, '>=', false);
  });

  it('keeps root $defs available for nested ref dropdowns when rootSchema is not explicitly passed', async () => {
    const schema = {
      type: 'object',
      $defs: {
        SharedType: {
          type: 'string'
        }
      },
      properties: {
        child: { type: 'string' }
      }
    } as any;

    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={() => {}} />
      </TooltipProvider>
    );

    // Properties are collapsed by default, so expand to see ref buttons
    const expandButtons = screen.getAllByRole('button', { name: /^Expand/i });
    if (expandButtons.length > 0) {
      fireEvent.click(expandButtons[0]);
    }

    const refButtons = screen.getAllByRole('button', { name: /^ref/i });
    assertComparison(refButtons.length, 1, '>=', false);

    fireEvent.click(refButtons[0]);
    assertDom(await screen.findByRole('button', { name: 'SharedType' }), 'in-document', undefined, false);
  });

  it('renders number facet + buttons above the Enum checkbox', async () => {
    const schema = { type: 'number' } as any;
    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={() => {}} />
      </TooltipProvider>
    );

    const minBtn = screen.getByRole('button', { name: '+ minimum' });
    const enumLabel = screen.getByText(/Enum \(constrained values\)/i);
    // add-button should appear before the enum control in the DOM
    assertBoolean(minBtn.compareDocumentPosition(enumLabel) & Node.DOCUMENT_POSITION_FOLLOWING, true, false);
  });

  it('renders array facet + buttons above the Enum checkbox', async () => {
    const schema = { type: 'array' } as any;
    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={() => {}} />
      </TooltipProvider>
    );

    const uniqueBtn = screen.getByRole('button', { name: '+ uniqueItems' });
    const enumLabels = screen.getAllByText(/Enum \(constrained values\)/i);
    const enumLabel = enumLabels.find((el) => el.getAttribute('for') === 'enum-root');
    assertBoolean(enumLabel !== undefined, true, false);
    assertBoolean(uniqueBtn.compareDocumentPosition(enumLabel!) & Node.DOCUMENT_POSITION_FOLLOWING, true, false);
  });

  it('places "+ default" in the facet toolbar for number nodes', async () => {
    const schema = { type: 'number' } as any;
    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={() => {}} />
      </TooltipProvider>
    );

    const toolbar = screen.getByTestId('facet-add-flow');
    assertDom(within(toolbar).getByRole('button', { name: '+ default' }), 'in-document', undefined, false);
  });

  it('places "+ default" in the facet toolbar for array nodes', async () => {
    const schema = { type: 'array' } as any;
    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={() => {}} />
      </TooltipProvider>
    );

    // There may be multiple `facet-add-flow` containers on the page (root + items);
    // find the one that contains the array-specific '+ uniqueItems' button and assert
    const toolbars = screen.getAllByTestId('facet-add-flow');
    const toolbar = toolbars.find((t) => within(t).queryByRole('button', { name: '+ uniqueItems' }));
    assertBoolean(toolbar !== undefined, true, false);
    assertDom(within(toolbar!).getByRole('button', { name: '+ default' }), 'in-document', undefined, false);
  });

  it('opens floating additionalProperties popover and auto-saves draft on close', async () => {
    const initial = { type: 'object', additionalProperties: { type: 'string' } } as any;
    const calls: any[] = [];

    function Controlled() {
      const [s, setS] = React.useState(initial);
      return (
        <TooltipProvider>
          <SchemaEditorForm
            schema={s}
            onChange={(next) => { calls.push(next); setS(next); }}
          />
        </TooltipProvider>
      );
    }

    render(<Controlled />);

    const editBtn = screen.getByLabelText('edit-additional-properties-root');
    fireEvent.click(editBtn);

    const pop = await screen.findByTestId('ap-popover-content');
    // inside popover, change the subschema type from string -> number
    const numberBtn = within(pop).getByRole('button', { name: /Number/i });
    fireEvent.click(numberBtn);

    // Close the popover (Close button commits draft on close)
    const closeBtn = within(pop).getByRole('button', { name: /Close/i });
    fireEvent.click(closeBtn);

    // Parent should receive the updated additionalProperties schema
    assertComparison(calls.length, 0, '>', false);
    const last = calls[calls.length - 1];
    assertBoolean(last.additionalProperties !== undefined, true, false);
    assertEqual((last.additionalProperties as any).type, 'number', false, false);
  });

  it('Edit button opens the floating editor', async () => {
    const initial = { type: 'object', additionalProperties: { type: 'string' } } as any;
    function Controlled() {
      const [s, setS] = React.useState(initial);
      return (
        <TooltipProvider>
          <SchemaEditorForm schema={s} onChange={(next) => setS(next)} />
        </TooltipProvider>
      );
    }

    render(<Controlled />);

    // radio is already checked; click the Edit button to open the floating popover editor
    const editBtn = screen.getByLabelText('edit-additional-properties-root');
    assertDom(screen.getByLabelText('additional-schema-root'), 'checked', undefined, false);

    fireEvent.click(editBtn);

    const pop = await screen.findByTestId('ap-popover-content');
    assertDom(pop, 'in-document', undefined, false);
  });

  it('wraps long nested ref paths in the imported ref banner', async () => {
    const schema = {
      type: 'object',
      $ref: '#/$defs/SomeExtremelyLongDefinitionNameThatWouldOtherwiseStretchThePanel',
      $defs: {
        SomeExtremelyLongDefinitionNameThatWouldOtherwiseStretchThePanel: {
          type: 'object',
          properties: {
            child: { type: 'string' },
          },
        },
      },
    } as any;

    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} path={['child']} onChange={() => {}} />
      </TooltipProvider>
    );

    const refBanner = await screen.findByText(/^Ref:/i);
    const code = refBanner.parentElement?.querySelector('code');

    assertDom(code, 'in-document', undefined, false);
    assertDom(code, 'text-content', /SomeExtremelyLongDefinitionNameThatWouldOtherwiseStretchThePanel/, false);
  });

  it('allows adding and removing properties', () => {
    const schema = {
      type: 'object',
      properties: {
        prop1: { type: 'string' }
      }
    } as any;
    const handleChange = mockFunction();

    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={handleChange} />
      </TooltipProvider>
    );

    // Find the property group by test ID
    const prop1Group = screen.getByTestId('prop-prop1');
    assertDom(prop1Group, 'in-document', undefined, false);

    // Expand the property first to see the Remove button
    const expandBtn = within(prop1Group).getByRole('button', { name: /Expand/i });
    fireEvent.click(expandBtn);

    // Now find and click Remove button
    const removeBtn = within(prop1Group).getByRole('button', { name: /Remove/i });
    fireEvent.click(removeBtn);

    // After clicking remove, handleChange should be called with properties: {}
    assertCalled(handleChange, false);
    const lastCall = handleChange.mock.calls[handleChange.mock.calls.length - 1][0];
    assertEqual(lastCall.properties, {}, true, false);
  });

  it('displays ref button in nested property when root schema has definitions', async () => {
    const schema = {
      type: 'object',
      properties: {
        userId: { type: 'string' },
        metadata: {
          type: 'object',
          properties: {
            created: { type: 'string' }
          }
        }
      },
      $defs: {
        user: { type: 'object', properties: { name: { type: 'string' } } }
      }
    } as any;

    const handleChange = mockFunction();

    render(
      <TooltipProvider>
        <SchemaEditorForm schema={schema} onChange={handleChange} />
      </TooltipProvider>
    );

    // Properties are collapsed by default; need to expand at least one to see ref buttons
    const expandButtons = screen.getAllByRole('button', { name: /^Expand/i });
    if (expandButtons.length > 0) {
      fireEvent.click(expandButtons[0]);
    }
    
    // After expanding, ref buttons should be visible
    const refButtons = screen.queryAllByRole('button', { name: /^ref/i });
    assertComparison(refButtons.length, 0, '>', false);
  });
});
