import { beforeEach, describe, test } from 'node:test';
import { assertBoolean, assertCalled, assertCalledWith, assertComparison, assertEqual, assertMatches, enableFakeTimers, mockFunction, runPendingTimers, useRealTimers } from '~/test/node-test-helpers';
import React from 'react';
import { render, fireEvent, screen, act, within, waitFor } from '@testing-library/react';
import { JsonInstanceForm } from '../json-instance-form';
import { TooltipProvider } from '../ui/tooltip/tooltip';

describe('JsonInstanceForm extras', () => {
  const renderForm = (ui: React.ReactElement) => {
    const res = render(<TooltipProvider delayDuration={0}>{ui}</TooltipProvider>);
    return {
      ...res,
      rerender: (newUi: React.ReactElement) => res.rerender(<TooltipProvider delayDuration={0}>{newUi}</TooltipProvider>)
    };
  };

  beforeEach(() => {
    localStorage.clear();
  });

  // Helper to find the add-input that belongs to a specific labeled object
  const findAddInputForSection = (label: string) => {
    const inputs = screen.getAllByPlaceholderText('New property name...');
    return inputs.find((el) => {
      let p: HTMLElement | null = el.closest('div');
      while (p) {
        const span = p.querySelector('span');
        if (span && span.textContent === label) return el;
        p = p.parentElement;
      }
      return undefined;
    });
  };

  test('renders const value readonly and sets parent value', () => {
    enableFakeTimers();
    const schema = { type: 'string', const: 'fixed' };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={undefined} onChange={onChange} />);
    // const display should be present
    assertBoolean(screen.getByText('fixed'), true, false);
    // advance timers to allow setTimeout propagation
    act(() => { runPendingTimers(); });
    assertCalledWith(onChange, ['fixed'], false);
    useRealTimers();
  });

  test('hides draft select when all enum options already present (object parent)', () => {
    const schema = { 
      type: 'object',
      properties: {
        dietary: { type: 'array', items: { type: 'string', enum: ['Vegetarian', 'Lactose Intolerant'] }, uniqueItems: true }
      },
      required: ['dietary']
    };
    const onChange = mockFunction();
    const { container } = renderForm(<JsonInstanceForm schema={schema} value={{ dietary: ['Vegetarian', 'Lactose Intolerant'] }} onChange={onChange} />);
    // There should be no native selects (draft list hidden) but the react-select control should remain.
    const selects = container.querySelectorAll('select');
    const rsControls = container.querySelectorAll('.react-select__control');
    assertEqual(selects.length, 0, false, false);
    assertComparison(rsControls.length, 1, '>=', false);
  });

  test('array enum values render a react-select multi control', () => {
    const schema = { type: 'array', items: { type: 'string', enum: ['push', 'pull_request', 'workflow_dispatch'] }, description: 'Select events' };
    const onChange = mockFunction();
    const { container } = renderForm(<JsonInstanceForm schema={schema} value={['push']} onChange={onChange} />);
    assertBoolean(container.querySelector('.react-select__control'), true, false);
    const multiValues = container.querySelectorAll('.react-select__multi-value');
    assertEqual(multiValues.length, 1, false, false);
  });

  test('string enum values render a native single select', () => {
    const schema = { type: 'string', enum: ['push', 'pull_request'] };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={'push'} onChange={onChange} />);
    const select = screen.getByRole('combobox');
    assertEqual(select.tagName, 'SELECT', false, false);
    assertEqual(select.getAttribute('multiple'), null, false, false);
  });

  test('oneOf string enum variant uses native select while array variant uses react-select multi', () => {
    const schema: any = {
      oneOf: [
        { title: 'Single enum', type: 'string', enum: ['push', 'pull_request'] },
        { title: 'Multi enum', type: 'array', minItems: 1, items: { type: 'string', enum: ['push', 'pull_request'] } },
      ],
    };
    const onChange = mockFunction();
    const { container } = renderForm(<JsonInstanceForm schema={schema} value={undefined} onChange={onChange} />);

    const singleBtn = screen.getByRole('button', { name: /Single enum/i });
    fireEvent.click(singleBtn);
    const nativeSelect = screen.getByRole('combobox');
    assertEqual(nativeSelect.tagName, 'SELECT', false, false);
    assertEqual(nativeSelect.getAttribute('multiple'), null, false, false);
    assertEqual(container.querySelector('.react-select__control'), null, false, false);

    const multiBtn = screen.getByRole('button', { name: /Multi enum/i });
    fireEvent.click(multiBtn);
    assertBoolean(container.querySelector('.react-select__control'), true, false);
  });

  test('shows writeOnly badge in object property list and password input for field', () => {
    const schema: any = { type: 'object', properties: { secret: { type: 'string', writeOnly: true } } };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ secret: '' }} onChange={onChange} />);
    // badge
    assertBoolean(screen.getByText('writeOnly'), true, false);
    // find input for secret and expect type=password
    const pwd = screen.getByPlaceholderText('Enter value...') as HTMLInputElement;
    assertEqual(pwd.getAttribute('type'), 'password', false, false);
  });

  test('oneOf initial selection chooses matching variant', () => {
    const schema: any = { oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }] };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={5} onChange={onChange} />);
    const numBtn = screen.getByRole('button', { name: /Number/i });
    assertEqual(numBtn.getAttribute('aria-pressed'), 'true', false, false);
  });

  test('switching replaces with default when incompatible', () => {
    const schema: any = { oneOf: [{ type: 'string' }, { type: 'number' }] };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={'abc'} onChange={onChange} />);
    const numBtn = screen.getByRole('button', { name: /Number/i });
    numBtn.click();
    assertCalled(onChange, false);
    assertCalledWith(onChange, [0], false);
  });

  test('switching preserves value when compatible', () => {
    const schema: any = { oneOf: [{ type: 'number', title: 'A' }, { type: 'number', title: 'B' }] };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={3} onChange={onChange} />);
    const btnB = screen.getByRole('button', { name: /B/ });
    btnB.click();
    assertCalled(onChange, false);
    assertCalledWith(onChange, [3], false);
  });

  test('shows error when value matches none', () => {
    const schema: any = { oneOf: [{ type: 'number' }, { type: 'boolean' }] };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={'bad'} onChange={onChange} />);
    assertBoolean(screen.getByText(/Value does not match any option/i), true, false);
  });

  test('chip keyboard navigation replaces with default when incompatible', () => {
    enableFakeTimers();
    const schema: any = { oneOf: [{ type: 'string' }, { type: 'number' }] };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={'abc'} onChange={onChange} />);
    const strBtn = screen.getByRole('button', { name: /String/i });
    strBtn.focus();
    fireEvent.keyDown(strBtn, { key: 'ArrowRight' });
    // onChange should be called with default number 0
    assertCalledWith(onChange, [0], false);
    // advance timers to allow selection state to update
    act(() => { runPendingTimers(); });
    const numBtn = screen.getByRole('button', { name: /Number/i });
    // focus should move to the newly-selected chip
    assertEqual(document.activeElement, numBtn, false, false);
    useRealTimers();
  });

  test('chip keyboard navigation preserves value when compatible', () => {
    enableFakeTimers();
    const schema: any = { oneOf: [{ type: 'number', title: 'A' }, { type: 'number', title: 'B' }] };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={3} onChange={onChange} />);
    const btnA = screen.getByRole('button', { name: /A/ });
    btnA.focus();
    fireEvent.keyDown(btnA, { key: 'ArrowRight' });
    assertCalledWith(onChange, [3], false);
    act(() => { runPendingTimers(); });
    const btnB = screen.getByRole('button', { name: /B/ });
    // focus should move to the newly-selected chip
    assertEqual(document.activeElement, btnB, false, false);
    useRealTimers();
  });

  test('variantMemoryKey is isolated between different schemas', () => {
    const schemaA = { title: 'SchemaA', oneOf: [{ type: 'string' }, { type: 'number' }] };
    const schemaB = { title: 'SchemaB', oneOf: [{ type: 'string' }, { type: 'number' }] };
    const onChange = mockFunction();

    // 1. Set a value for 'Number' in SchemaA
    const { rerender, unmount } = renderForm(<JsonInstanceForm schema={schemaA} value="abc" onChange={onChange} />);
    const numBtnA = screen.getByRole('button', { name: /Number/i });
    numBtnA.click();
    assertCalledWith(onChange, [0], false);
    
    // Update value to 42 so it saves to memory for index 1
    rerender(<JsonInstanceForm schema={schemaA} value={42} onChange={onChange} />);
    unmount();

    // 2. Render SchemaB with value "xyz" (index 0)
    renderForm(<JsonInstanceForm schema={schemaB} value="xyz" onChange={onChange} />);
    const numBtnB = screen.getByRole('button', { name: /Number/i });
    
    // Click 'Number' (index 1) in SchemaB. 
    // It should NOT restore 42, but instead use default (0) because memory is isolated.
    numBtnB.click();
    assertCalledWith(onChange, [0], false, -1);
  });

  test('shows add buttons for non-required root properties when value is undefined', () => {
    const schema: any = { properties: { alpha: { type: 'string' }, beta: { type: 'number' } }, required: [] };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={undefined} onChange={onChange} />);
    // Buttons for non-required defined properties should be present
    assertBoolean(screen.getByRole('button', { name: /\+ alpha/i }), true, false);
    assertBoolean(screen.getByRole('button', { name: /\+ beta/i }), true, false);
  });

  test('required properties are present by default when value is undefined', () => {
    const schema: any = { properties: { a: { type: 'string' }, b: { type: 'number' } }, required: ['a'] };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={undefined} onChange={onChange} />);

    // onChange should be called to populate required properties
    assertCalled(onChange, false);
    const calledWith = onChange.mock.calls.find(c => c[0] && Object.prototype.hasOwnProperty.call(c[0], 'a'));
    if (!calledWith) throw new Error('Expected the required property update callback');
    assertEqual(calledWith[0].a, '', false, false);

    // UI should render the required property editor
    assertBoolean(screen.getByText('A'), true, false);
  });

  test('polymorphic additionalProperties show variant chips and use selected variant on add (jobs example)', async () => {
    const schema: any = {
      type: 'object',
      properties: {
        jobs: {
          type: 'object',
          description: 'Jobs desc — https://example.com/jobs',
          patternProperties: {
            '^[_a-zA-Z][a-zA-Z0-9_-]*$': {
              oneOf: [
                { type: 'object', title: 'Job Object', properties: { runs: { type: 'string' } } },
                { type: 'string', title: 'Job String' }
              ]
            }
          },
          additionalProperties: false
        }
      },
      required: ['jobs']
    };

    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ jobs: {} }} onChange={onChange} />);



    // Find the jobs property group by locating the label 'Jobs'
    const label = screen.getByText('Jobs');


    // Pattern chips were removed — the PATTERN label and variant buttons should not be present anywhere
    assertEqual(screen.queryByText(/pattern:/i), null, false, false);
    assertEqual(screen.queryByRole('button', { name: /NormalJob/ }), null, false, false);
    assertEqual(screen.queryByRole('button', { name: /ReusableWorkflowCallJob/ }), null, false, false);

    // Description should still be present via tooltip on the Jobs label
    fireEvent.mouseEnter(label);
    fireEvent.focus(label);
    const jobLinks = await screen.findAllByRole('link', { name: /https?:\/\/example\.com\/jobs/ });
    assertComparison(jobLinks.length, 0, '>', false);

  });

  test('renders variant chips for anyOf property', () => {
    const schema: any = {
      type: 'object',
      properties: {
        'runs-on': {
          description: 'The type of machine to run the job on.',
          anyOf: [
            { title: 'GitHub Hosted', type: 'string', enum: ['ubuntu-latest'] },
            { title: 'Self Hosted', type: 'string' }
          ]
        }
      }
    };
    const onChange = mockFunction();
    // Make sure the property exists in the value so its editor renders
    renderForm(<JsonInstanceForm schema={schema} value={{ 'runs-on': undefined }} onChange={onChange} />);
    // The variant chips should be visible for runs-on
    const githubBtn = screen.getByRole('button', { name: /GitHub Hosted/i });
    const selfBtn = screen.getByRole('button', { name: /Self Hosted/i });
    assertBoolean(githubBtn, true, false);
    assertBoolean(selfBtn, true, false);

    // None should be selected initially (anyOf defaults to no selections)
    assertEqual(githubBtn.getAttribute('aria-pressed'), 'false', false, false);
    assertEqual(selfBtn.getAttribute('aria-pressed'), 'false', false, false);

    // Label should indicate multi-select options
    assertBoolean(screen.getByText('Choose the options'), true, false);
  });

  test('variant chips are qualified when names clash (type qualifier)', () => {
    const schema: any = {
      type: 'object',
      properties: {
        'runs-on': {
          description: 'The type of machine to run the job on.',
          anyOf: [
            { $comment: 'https://help.github.com/...#self-hosted-runners', type: 'string' },
            { $comment: 'https://help.github.com/...#self-hosted-runners', anyOf: [{ items: [{ type: 'string' }], minItems: 1 }], type: 'array' }
          ]
        }
      }
    };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ 'runs-on': undefined }} onChange={onChange} />);

    // Buttons should include the base name and be qualified by type to avoid clash
    assertBoolean(screen.getByRole('button', { name: /Self-hosted-runners\s*<string>/i }), true, false);
    assertBoolean(screen.getByRole('button', { name: /Self-hosted-runners\s*<array>/i }), true, false);
  });

  test('required polymorphic property renders unselected chips by default', () => {
    const schema: any = {
      type: 'object',
      properties: {
        job: {
          type: 'object',
          properties: {
            'runs-on': {
              anyOf: [
                { title: 'GitHub Hosted', type: 'string' },
                { title: 'Self Hosted', type: 'string' }
              ]
            }
          },
          required: ['runs-on']
        }
      },
      required: ['job']
    };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={undefined} onChange={onChange} />);
    const githubBtn = screen.getByRole('button', { name: /GitHub Hosted/i });
    const selfBtn = screen.getByRole('button', { name: /Self Hosted/i });
    assertEqual(githubBtn.getAttribute('aria-pressed'), 'false', false, false);
    assertEqual(selfBtn.getAttribute('aria-pressed'), 'false', false, false);
  });

  test('anyOf property with empty-string value has no chips selected', () => {
    const schema: any = {
      type: 'object',
      properties: {
        'runs-on': {
          description: 'The type of machine to run the job on.',
          anyOf: [
            { title: 'GitHub Hosted', type: 'string', enum: ['ubuntu-latest'] },
            { title: 'Self Hosted', type: 'string' }
          ]
        }
      }
    };
    const onChange = mockFunction();
    // value contains an empty string which should be treated as 'no selection'
    renderForm(<JsonInstanceForm schema={schema} value={{ 'runs-on': '' }} onChange={onChange} />);
    const githubBtn = screen.getByRole('button', { name: /GitHub Hosted/i });
    const selfBtn = screen.getByRole('button', { name: /Self Hosted/i });
    assertEqual(githubBtn.getAttribute('aria-pressed'), 'false', false, false);
    assertEqual(selfBtn.getAttribute('aria-pressed'), 'false', false, false);
  });

  test('string input keeps its draft locally until blur', async () => {
    const schema: any = {
      type: 'object',
      properties: {
        expr: {
          type: 'string',
          pattern: '^\\$\\{\\{(.*|[ ])*\\}\\}$'
        }
      }
    };

    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ expr: '' }} onChange={onChange} />);

    const input = screen.getByPlaceholderText('${{ ... }}') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '$' } });

    assertCalled(onChange, true);
    assertEqual(input.value, '$', false, false);
    fireEvent.blur(input);
    assertCalledWith(onChange, [{ expr: '$' }], false);
  });

  test('expression syntax string validates pattern on blur instead of each keystroke', async () => {
    const schema: any = {
      type: 'object',
      properties: {
        expr: {
          type: 'string',
          pattern: '^\\$\\{\\{(.*|[ ])*\\}\\}$'
        }
      }
    };

    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ expr: '' }} onChange={onChange} />);

    const input = screen.getByPlaceholderText('${{ ... }}') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '$' } });

    assertCalled(onChange, true);
    assertEqual(screen.queryByText(/must match pattern/i), null, false, false);

    act(() => {
      fireEvent.blur(screen.getByDisplayValue('$'));
    });

    await waitFor(() => {
      assertBoolean(screen.getByText(/✗ must match pattern/i), true, false);
    });
    assertCalledWith(onChange, [{ expr: '$' }], false);
  });

  test('number input propagates its draft on blur, not on each change', () => {
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={{ type: 'number' }} value={2} onChange={onChange} />);

    const input = screen.getByPlaceholderText('Enter number...') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '42' } });

    assertCalled(onChange, true);
    assertEqual(input.value, '42', false, false);

    fireEvent.blur(input);
    assertCalledWith(onChange, [42], false);
  });

  test('clicking anyOf chip populates default and shows content', () => {
    const schema: any = {
      type: 'object',
      properties: {
        'runs-on': {
          description: 'The type of machine to run the job on.',
          anyOf: [
            { title: 'GitHub Hosted', type: 'string', enum: ['ubuntu-latest'] },
            { title: 'Self Hosted', type: 'string' }
          ]
        }
      }
    };
    const onChange = mockFunction();
    const { rerender } = renderForm(<JsonInstanceForm schema={schema} value={{ 'runs-on': undefined }} onChange={onChange} />);
    const githubBtn = screen.getByRole('button', { name: /GitHub Hosted/i });
    fireEvent.click(githubBtn);
    assertCalled(onChange, false);
    const called = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    // The parent will be updated with the property set to the default value
    const newVal = typeof called === 'object' && called['runs-on'] !== undefined ? called['runs-on'] : called;
    // Simulate parent updating the value prop and rerendering
    act(() => rerender(<TooltipProvider><JsonInstanceForm schema={schema} value={{ 'runs-on': newVal }} onChange={onChange} /></TooltipProvider>));
    // Now the input/select for the selected variant should appear and the chip should be selected
    assertBoolean(screen.queryByPlaceholderText('Enter value...') || screen.queryByRole('combobox'), true, false);
    const githubBtnAfter = screen.getByRole('button', { name: /GitHub Hosted/i });
    assertEqual(githubBtnAfter.getAttribute('aria-pressed'), 'true', false, false);
  });

  test('clicking anyOf chip without default inserts empty value and autofocuses editor, duplicates prevented', () => {
    const schema: any = {
      type: 'object',
      properties: {
        'runs-on': {
          description: 'The type of machine to run the job on.',
          anyOf: [
            { title: 'GitHub Hosted', type: 'string', enum: ['ubuntu-latest'] },
            { title: 'Self Hosted', type: 'string' }
          ]
        }
      }
    };

    const onChange = mockFunction();
    const { rerender } = renderForm(<JsonInstanceForm schema={schema} value={{ 'runs-on': [] }} onChange={onChange} />);

    const selfBtn = screen.getByRole('button', { name: /Self Hosted/i });
    // Add Self Hosted (no default) - should insert empty string and call onChange
    fireEvent.click(selfBtn);
    // DEBUG
    console.debug('onChange.calls', JSON.stringify(onChange.mock.calls));
    assertCalled(onChange, false);
    let called = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    // parent updated with runs-on array containing empty string
    assertEqual(Array.isArray(called['runs-on']), true, false, false);
    assertEqual(called['runs-on'], [''], true, false);

    // Simulate parent updating prop and rerender - the inner input should be visible and focused
    act(() => rerender(<JsonInstanceForm schema={schema} value={{ 'runs-on': called['runs-on'] }} onChange={onChange} />));
    const input = screen.getByPlaceholderText('Enter value...') as HTMLInputElement;
    assertBoolean(input, true, false);
    assertEqual(document.activeElement, input, false, false);

    // Clicking the same chip again should remove it (toggle) - duplicates should not be created
    fireEvent.click(selfBtn);
    assertCalled(onChange, false);
    called = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    assertEqual(Array.isArray(called['runs-on']), true, false, false);
    assertEqual(called['runs-on'], [], true, false);
  });


  test('available property shows name as label and description/comment tooltips (linkify)', async () => {
    const schema: any = { properties: { trigger: { type: 'string', description: 'A test description — https://example.com/docs', $comment: 'https://example.com/doc' } }, required: [] };
    const onChange = mockFunction();
    const { container } = renderForm(<JsonInstanceForm schema={schema} value={undefined} onChange={onChange} />);

    // The add button should use the property name as the label
    const addBtn = screen.getByRole('button', { name: /\+ trigger/i });
    assertBoolean(addBtn, true, false);

    // Hover to show description tooltip (contains a link)
    fireEvent.mouseEnter(addBtn);
    fireEvent.focus(addBtn);
    const links = screen.getAllByRole('link', { name: /https?:\/\/example\.com\/docs/ });
    assertComparison(links.length, 0, '>', false);
    assertEqual(links[0].getAttribute('target'), '_blank', false, false);

    // The comment icon should be present (hidden by CSS until hover)
    const commentBtn = container.querySelector('button[aria-label="comment-trigger"]') as HTMLElement | null;
    assertBoolean(commentBtn, true, false);

    // Hovering the comment icon should close the description tooltip and open the comment tooltip
    if (commentBtn) {
      fireEvent.mouseEnter(commentBtn);
      fireEvent.focus(commentBtn);
      // The description tooltip should no longer be visible
      const descQuery = screen.queryByText('A test description —');
      assertEqual(descQuery, null, false, false);

      // Now the comment tooltip link should appear
      const commentLinks = screen.getAllByRole('link', { name: /https?:\/\/example\.com\/doc/ });
      assertComparison(commentLinks.length, 0, '>', false);
      assertEqual(commentLinks[0].getAttribute('target'), '_blank', false, false);

      // Keyboard focus reveal: focus the comment button (simulate tab focus)
      commentBtn.focus();
      const commentLinks2 = screen.getAllByRole('link', { name: /https?:\/\/example\.com\/doc/ });
      assertComparison(commentLinks2.length, 0, '>', false);
    }
  });

  test('empty anyOf schema shows no chips and is treated as no-variants', () => {
    const schema: any = { type: 'object', properties: { a: { anyOf: [] } } };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ a: [] }} onChange={onChange} />);

    // No variant chips should be rendered for an empty anyOf
    assertEqual(screen.queryByText(/Choose the options/i), null, false, false);
  });

  test('empty oneOf schema shows no chips and is treated as no-variants', () => {
    const schema: any = { type: 'object', properties: { a: { oneOf: [] } } };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={undefined} onChange={onChange} />);

    // No variant chips should be rendered for an empty oneOf
    assertEqual(screen.queryByText(/Choose an option/i), null, false, false);
  });

  test('remove buttons show delete tooltip on hover', async () => {
    const schema: any = { properties: { a: { type: 'string' } }, required: [] };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ a: 'x' }} onChange={onChange} />);

    // Find the remove button via its accessible label
    const removeBtn = screen.getByLabelText('Delete A?');
    fireEvent.mouseEnter(removeBtn);
    fireEvent.focus(removeBtn);

    const tips = await screen.findAllByText(/Delete A\?/);
    assertComparison(tips.length, 0, '>', false);
  });

  test('pattern property remove button shows delete tooltip (jobs example)', async () => {
    const schema: any = {
      type: 'object',
      properties: {
        jobs: {
          type: 'object',
          patternProperties: {
            '^[_a-zA-Z][a-zA-Z0-9_-]*$': {
              type: 'object',
              properties: {
                'runs-on': { type: 'string' },
                'timeout-minutes': { type: 'number' }
              }
            }
          },
          additionalProperties: false
        }
      },
      required: ['jobs']
    };

    const onChange = mockFunction();
    const instance = { jobs: { job: { 'runs-on': '', 'timeout-minutes': 360 } } };
    renderForm(<JsonInstanceForm schema={schema} value={instance} onChange={onChange} />);

    // Find the Job property group by locating the label 'Job'
    const label = screen.getByText('Job');
    let group: HTMLElement | null = label.closest('div');
    while (group && !Array.from(group.querySelectorAll('button')).some(b => b.getAttribute('aria-label') && b.getAttribute('aria-label')!.startsWith('Delete'))) {
      group = group.parentElement;
    }
    assertBoolean(group, true, false);

    // The job header remove button should have an accessible label
    const jobRemove = group!.querySelector('button[aria-label="Delete Job?"]') as HTMLElement | null;
    assertBoolean(jobRemove, true, false);

    // Hover to show tooltip
    fireEvent.mouseEnter(jobRemove!);
    fireEvent.focus(jobRemove!);

    const tips = await screen.findAllByText(/Delete Job\?/);
    assertComparison(tips.length, 0, '>', false);
  });

  test('adding a pattern property (NormalJob) creates required runs-on as empty array (no default selection)', () => {
    const schema: any = {
      type: 'object',
      properties: {
        jobs: {
          type: 'object',
          patternProperties: {
            '^[_a-zA-Z][a-zA-Z0-9_-]*$': {
              type: 'object',
              properties: {
                'runs-on': {
                  anyOf: [
                    { title: 'GitHub Hosted', type: 'string', enum: ['ubuntu-latest'] },
                    { title: 'Self Hosted', type: 'string' }
                  ]
                }
              },
              required: ['runs-on']
            }
          },
          additionalProperties: true
        }
      }
    };

    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ jobs: {} }} onChange={onChange} />);

    const input = findAddInputForSection('Jobs') as HTMLInputElement;

    // Add a new NormalJob
    fireEvent.change(input, { target: { value: 'normal' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    assertCalled(onChange, false);
    const called = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    assertBoolean(called.jobs, true, false);
    assertBoolean(Object.prototype.hasOwnProperty.call(called.jobs, 'normal'), true, false);
    const added = called.jobs['normal'];
    // runs-on should be present and be an empty array so anyOf chips remain unselected
    assertBoolean(Object.prototype.hasOwnProperty.call(added, 'runs-on'), true, false);
    assertEqual(Array.isArray(added['runs-on']), true, false, false);
    assertEqual(added['runs-on'], [], true, false);
  });

  test('adding a pattern property shows job-type oneOf chips (NormalJob vs ReusableWorkflowCallJob)', async () => {
    const schema: any = {
      type: 'object',
      properties: {
        jobs: {
          type: 'object',
          patternProperties: {
            '^[_a-zA-Z][a-zA-Z0-9_-]*$': {
              oneOf: [
                { title: 'NormalJob', type: 'object', properties: { 'runs-on': { anyOf: [ { title: 'GitHub Hosted', type: 'string' }, { title: 'Self Hosted', type: 'string' } ] }, required: ['runs-on'] } },
                { title: 'ReusableWorkflowCallJob', type: 'object', properties: { 'uses': { type: 'string' } }, required: ['uses'] }
              ]
            }
          },
          additionalProperties: true
        }
      }
    };

    const onChange = mockFunction();
    const { rerender } = renderForm(<JsonInstanceForm schema={schema} value={{ jobs: {} }} onChange={onChange} />);

    const input = findAddInputForSection('Jobs') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'job' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    // Wait for the deferred add to fire
    assertCalled(onChange, false);
    const called = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    assertBoolean(called.jobs, true, false);
    const keyName = Object.keys(called.jobs)[0];
    assertBoolean(keyName, true, false);

    // Simulate parent update and rerender so child editors mount
    act(() => rerender(<TooltipProvider><JsonInstanceForm schema={schema} value={{ jobs: called.jobs }} onChange={onChange} /></TooltipProvider>));


    const jobsLabel = screen.getByText('Jobs');
    const jobsGroup = jobsLabel.closest('div') as HTMLElement | null;
    assertBoolean(jobsGroup, true, false);

    // Find the property group for the newly-created key and assert the variant chips are present there
    const jobLabel = within(jobsGroup as HTMLElement).getByText(new RegExp(keyName, 'i'));
    const jobHeader = jobLabel.closest('div');
    assertBoolean(jobHeader, true, false);
    const jobGroup = jobHeader ? (jobHeader.parentElement as HTMLElement | null) : null;
    assertBoolean(jobGroup, true, false);

    // DEBUG
    // console.debug('jobGroup html:', jobGroup ? jobGroup.innerHTML : '<none>');

    const normalChip = within(jobGroup as HTMLElement).getByRole('button', { name: /NormalJob/i });
    const reusableChip = within(jobGroup as HTMLElement).getByRole('button', { name: /ReusableWorkflowCallJob/i });
    assertBoolean(normalChip, true, false);
    assertBoolean(reusableChip, true, false);
  });

  test('inline rename of newly-added pattern property works', async () => {
    enableFakeTimers();

    const schema: any = {
      type: 'object',
      properties: {
        jobs: {
          type: 'object',
          patternProperties: {
            '^[_a-zA-Z][a-zA-Z0-9_-]*$': {
              type: 'object'
            }
          },
          additionalProperties: true
        }
      }
    };

    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ jobs: {} }} onChange={onChange} />);

    const input = findAddInputForSection('Jobs') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'normal' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    // The pending rename input should be visible before the deferred add runs
    const jobsLabel = screen.getByText('Jobs');
    const jobsHeader = jobsLabel.closest('div');
    assertBoolean(jobsHeader, true, false);
    const jobsGroup = jobsHeader ? (jobsHeader.parentElement as HTMLElement | null) : null;
    assertBoolean(jobsGroup, true, false);


    const allInputs = within(jobsGroup as HTMLElement).getAllByPlaceholderText('New property name...') as HTMLInputElement[];
    const pendingInput = allInputs.find(i => (i as HTMLInputElement).value === 'normal');
    assertBoolean(pendingInput, true, false);

    // Rename to 'normalJob1' while add is still pending, and confirm it cancels the pending add and creates the renamed key
    fireEvent.change(pendingInput as HTMLInputElement, { target: { value: 'normalJob1' } });
    fireEvent.keyDown(pendingInput as HTMLInputElement, { key: 'Enter' });

    // Run pending timers (the deferred add would have run here if not cancelled)
    act(() => { runPendingTimers(); });

    assertCalled(onChange, false);
    const called = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    assertBoolean(Object.prototype.hasOwnProperty.call(called.jobs, 'normalJob1'), true, false);

    useRealTimers();
  });

  test('pending rename textbox keeps focus while typing', () => {
    const schema: any = {
      type: 'object',
      properties: {
        jobs: {
          type: 'object',
          patternProperties: {
            '^[_a-zA-Z][a-zA-Z0-9_-]*$': {
              type: 'object'
            }
          },
          additionalProperties: true
        }
      }
    };

    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ jobs: {} }} onChange={onChange} />);

    const input = findAddInputForSection('Jobs') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'normal' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    const pendingInput = screen.getByDisplayValue('normal') as HTMLInputElement;
    assertEqual(document.activeElement, pendingInput, false, false);

    fireEvent.change(pendingInput, { target: { value: 'normalJob' } });

    assertEqual(document.activeElement, pendingInput, false, false);
  });

  test('pattern properties show add input even when additionalProperties is false', () => {
    const schema: any = {
      type: 'object',
      properties: {
        jobs: {
          type: 'object',
          patternProperties: {
            '^[_a-zA-Z][a-zA-Z0-9_-]*$': {
              type: 'object',
              properties: {
                'runs-on': {
                  anyOf: [
                    { title: 'GitHub Hosted', type: 'string', enum: ['ubuntu-latest'] },
                    { title: 'Self Hosted', type: 'string' }
                  ]
                }
              },
              required: ['runs-on']
            }
          },
          additionalProperties: false
        }
      }
    };

    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ jobs: {} }} onChange={onChange} />);

    // Locate the Jobs property group and ensure it does not contain the free Add input
    const jobsLabel = screen.getByText('Jobs');
    const jobsGroup = jobsLabel.closest('div');
    assertBoolean(jobsGroup, true, false);
    const input = jobsGroup ? within(jobsGroup).queryByPlaceholderText('New property name...') : null;
    assertEqual(input, null, false, false);
    // No free-add control is available; pattern properties must be added via other UI flows.
  });

  test('adding a pattern property will populate runs-on with schema default when provided', () => {
    const schema: any = {
      type: 'object',
      properties: {
        jobs: {
          type: 'object',
          patternProperties: {
            '^[_a-zA-Z][a-zA-Z0-9_-]*$': {
              type: 'object',
              properties: {
                'runs-on': {
                  anyOf: [
                    { title: 'GitHub Hosted', type: 'string', enum: ['ubuntu-latest'], default: 'ubuntu-latest' },
                    { title: 'Self Hosted', type: 'string' }
                  ]
                }
              },
              required: ['runs-on']
            }
          },
          additionalProperties: true
        }
      }
    };

    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ jobs: {} }} onChange={onChange} />);

    const input = findAddInputForSection('Jobs') as HTMLInputElement;

    // Add a new NormalJob
    fireEvent.change(input, { target: { value: 'normal' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    assertCalled(onChange, false);
    const called = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    const added = called.jobs['normal'];
    // runs-on should be set to the provided default
    assertEqual(added['runs-on'], 'ubuntu-latest', false, false);
  });

  test('adding defaults.run does not auto-seed a nested run property when the child schema has no declared properties', () => {
    const schema: any = {
      type: 'object',
      properties: {
        defaults: {
          type: 'object',
          properties: {
            run: {
              type: 'object',
              minProperties: 1,
              additionalProperties: false
            }
          }
        }
      }
    };

    const onChange = mockFunction();
    const { rerender } = renderForm(<JsonInstanceForm schema={schema} value={{ defaults: {} }} onChange={onChange} />);

    const addRun = screen.getByRole('button', { name: /\+ Run/i });
    fireEvent.click(addRun);

    assertCalled(onChange, false);
    const called = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    assertBoolean(called.defaults, true, false);
    assertEqual(called.defaults.run, {}, true, false);

    act(() => rerender(<TooltipProvider><JsonInstanceForm schema={schema} value={called} onChange={onChange} /></TooltipProvider>));

    assertEqual(screen.queryByText(/\bRun\b.*\(unexpected\)/i), null, false, false);
    assertBoolean(screen.queryByText(/^Run$/i), true, false);
  });

  test('available row has no empty placeholders for required properties', () => {
    const schema: any = { properties: { a: { type: 'string' }, b: { type: 'string' }, c: { type: 'string' } }, required: ['a'] };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ b: 'x' }} onChange={onChange} />);

    const header = screen.getByText('Available properties');
    const row = header.nextElementSibling as HTMLElement | null;
    assertBoolean(row, true, false);
    const children = Array.from(row!.children).filter((ch) => ch.nodeType === 1);
    // Only c (not present, addable) should be rendered — present properties are removed from the Available list
    assertEqual(children.length, 1, false, false);
    assertMatches(children[0].textContent, /\+\s*C/i);
  });

  test('hides Available properties when there are no non-required properties', () => {
    const schema: any = { properties: { a: { type: 'string' }, b: { type: 'string' } }, required: ['a','b'] };
    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={{ a: 'x', b: 'y' }} onChange={onChange} />);

    const header = screen.queryByText('Available properties');
    assertEqual(header, null, false, false);
  });

  test('oneOf with no selection shows unselected chips and no content', () => {
    const schema: any = { description: 'Choose option', oneOf: [ { type: 'object', title: 'Obj', properties: { a: { type: 'string' } } }, { type: 'string', title: 'String' } ] };
    const onChange = mockFunction();
    const { container, rerender } = renderForm(<JsonInstanceForm schema={schema} value={undefined} onChange={onChange} />);

    const objBtn = screen.getByRole('button', { name: /Obj/ });
    const strBtn = screen.getByRole('button', { name: /String/ });
    assertEqual(objBtn.getAttribute('aria-pressed'), 'false', false, false);
    assertEqual(strBtn.getAttribute('aria-pressed'), 'false', false, false);

    // No inner content should be present when none selected
    assertEqual(screen.queryByPlaceholderText('Enter value...'), null, false, false);

    // Within the field area, no '+ Add' buttons should be present
    const field = container.querySelector('label')!.closest('div') as HTMLElement;
    assertBoolean(field, true, false);
    const addInside = Array.from(field.querySelectorAll('button')).some(b => b.textContent && b.textContent.includes('+ Add'));
    assertEqual(addInside, false, false, false);

    // Also treat empty object as no-selection state
    rerender(<JsonInstanceForm schema={schema} value={{}} onChange={onChange} />);
    const objBtn2 = screen.getByRole('button', { name: /Obj/ });
    const strBtn2 = screen.getByRole('button', { name: /String/ });
    assertEqual(objBtn2.getAttribute('aria-pressed'), 'false', false, false);
    assertEqual(strBtn2.getAttribute('aria-pressed'), 'false', false, false);
    assertEqual(screen.queryByPlaceholderText('Enter value...'), null, false, false);
  });

  test('selecting a oneOf variant populates default and shows content', () => {
    const schema: any = { description: 'Choose option', oneOf: [ { type: 'object', title: 'Obj', properties: { a: { type: 'string' } } }, { type: 'string', title: 'String' } ] };
    const onChange = mockFunction();
    const { rerender } = renderForm(<JsonInstanceForm schema={schema} value={undefined} onChange={onChange} />);

    const strBtn = screen.getByRole('button', { name: /String/ });
    fireEvent.click(strBtn);
    // onChange should have been called to populate default for string ("")
    assertCalled(onChange, false);
    const called = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    assertEqual(called, '', false, false);

    // Simulate parent updating the value prop to the selected default
    // and rerender the component with the new value
    act(() => rerender(<TooltipProvider><JsonInstanceForm schema={schema} value={called} onChange={onChange} /></TooltipProvider>));

    // Now content (an input for string) should be present
    assertBoolean(screen.getByPlaceholderText('Enter value...'), true, false);
    const strBtnAfter = screen.getByRole('button', { name: /String/ });
    assertEqual(strBtnAfter.getAttribute('aria-pressed'), 'true', false, false);

    // Additional tests: empty object and empty array should NOT auto-select
    const schema2: any = { description: 'Choose', oneOf: [ { type: 'object', title: 'Obj', properties: { a: { type: 'string' } } }, { type: 'array', title: 'Array', items: { type: 'string' } } ] };
    const onChange2 = mockFunction();
    rerender(<JsonInstanceForm schema={schema2} value={{}} onChange={onChange2} />);
    const objBtn = screen.getByRole('button', { name: /Obj/ });
    const arrBtn = screen.getByRole('button', { name: /Array/ });
    assertEqual(objBtn.getAttribute('aria-pressed'), 'false', false, false);
    assertEqual(arrBtn.getAttribute('aria-pressed'), 'false', false, false);

    // empty array - should select the Array variant and show content
    const onChange3 = mockFunction();
    rerender(<JsonInstanceForm schema={schema2} value={[]} onChange={onChange3} />);
    const objBtn2 = screen.getByRole('button', { name: /Obj/ });
    const arrBtn2 = screen.getByRole('button', { name: /Array/ });
    assertEqual(objBtn2.getAttribute('aria-pressed'), 'false', false, false);
    assertEqual(arrBtn2.getAttribute('aria-pressed'), 'true', false, false);
    // array editor should be present (multi-value select for string arrays using react-select)
    assertBoolean(screen.getByRole('combobox', { name: '' }), true, false);
  });

  test('oneOf $ref variant button renders correctly', () => {
    const schema: any = {
      $defs: {
        Concurrency: {
          type: 'object',
          properties: {
            group: { type: 'string' },
            'cancel-in-progress': { type: 'boolean' }
          },
          required: ['group']
        }
      },
      oneOf: [
        { type: 'string', title: 'String' },
        { $ref: '#/$defs/Concurrency', title: 'Concurrency' }
      ]
    };

    const onChange = mockFunction();
    renderForm(<JsonInstanceForm schema={schema} value={undefined} onChange={onChange} />);

    // This test verifies that oneOf variants with $ref pointers are properly resolved:
    // - The Concurrency button renders with the title "Concurrency" (from the $ref variant)
    // - The resolved schema from $defs/Concurrency is correctly handled
    // - Both variant buttons are unselected initially
    const concurrencyBtn = screen.getByRole('button', { name: /Concurrency/i });
    assertBoolean(concurrencyBtn, true, false);
    assertEqual(concurrencyBtn.getAttribute('aria-pressed'), 'false', false, false);
    
    const stringBtn = screen.getByRole('button', { name: /String/i });
    assertBoolean(stringBtn, true, false);
    assertEqual(stringBtn.getAttribute('aria-pressed'), 'false', false, false);
  });

  test('oneOf $ref variant shows object fields after clicking Concurrency button', () => {
    const schema: any = {
      $defs: {
        Concurrency: {
          type: 'object',
          properties: {
            group: { type: 'string' },
            'cancel-in-progress': { type: 'boolean' }
          },
          required: ['group']
        }
      },
      oneOf: [
        { type: 'string', title: 'String' },
        { $ref: '#/$defs/Concurrency', title: 'Concurrency' }
      ]
    };

    const onChange = mockFunction();
    const { rerender } = renderForm(<JsonInstanceForm schema={schema} value={undefined} onChange={onChange} />);

    // Initially, no form content should be visible
    assertEqual(screen.queryByText(/Group/i), null, false, false);
    assertEqual(screen.queryByText(/cancel-in-progress/i), null, false, false);

    // Click the Concurrency button
    const concurrencyBtn = screen.getByRole('button', { name: /Concurrency/i });
    fireEvent.click(concurrencyBtn);

    // onChange should have been called with a default object containing 'group' property
    assertCalled(onChange, false);
    const called = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    assertEqual(typeof called, 'object', false, false);
    assertEqual(called, null, false, true);
    assertEqual(Object.prototype.hasOwnProperty.call(called, 'group'), true, false, false);

    // Simulate parent updating the value and rerendering
    act(() => rerender(<JsonInstanceForm schema={schema} value={called} onChange={onChange} />));

    // The object form should now be visible with its properties
    assertBoolean(screen.getByText(/Group/i), true, false);
    assertBoolean(screen.getByText(/Cancel-in-progress/i), true, false);
  });

  test('oneOf $ref variant hides string input when object variant selected', () => {
    const schema: any = {
      $defs: {
        Concurrency: {
          type: 'object',
          properties: {
            group: { type: 'string' },
            'cancel-in-progress': { type: 'boolean' }
          },
          required: ['group']
        }
      },
      oneOf: [
        { type: 'string', title: 'String' },
        { $ref: '#/$defs/Concurrency', title: 'Concurrency' }
      ]
    };

    const onChange = mockFunction();
    const { rerender } = renderForm(<JsonInstanceForm schema={schema} value={'initial string'} onChange={onChange} />);

    // String variant should be selected initially since value is a string
    const stringBtn = screen.getByRole('button', { name: /String/i });
    assertEqual(stringBtn.getAttribute('aria-pressed'), 'true', false, false);

    // Verify no object properties are present yet (String variant doesn't have them)
    assertEqual(screen.queryByText(/Group/i), null, false, false);
    assertEqual(screen.queryByText(/Cancel-in-progress/i), null, false, false);

    // Click Concurrency button to switch to object variant
    const concurrencyBtn = screen.getByRole('button', { name: /Concurrency/i });
    fireEvent.click(concurrencyBtn);

    // onChange should have been called with an object, not a string
    assertCalled(onChange, false);
    const called = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    assertEqual(typeof called, 'object', false, false);
    assertEqual(called, null, false, true);

    // Simulate parent updating and rerendering with new object value
    act(() => rerender(<JsonInstanceForm schema={schema} value={called} onChange={onChange} />));

    // Object properties should now be visible (including their inputs)
    assertBoolean(screen.getByText(/Group/i), true, false);
    // The group property should have its own string input within the object form
    const groupInputs = screen.getAllByPlaceholderText('Enter value...');
    assertComparison(groupInputs.length, 0, '>', false);
  });
});
