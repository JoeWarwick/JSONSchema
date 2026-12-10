import { describe, it } from 'node:test';
import { assertCalled, assertCalledTimes, assertContains, assertDom, assertEqual, assertLength, mockFunction } from '~/test/node-test-helpers';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { AddWorkbenchContext } from '../state/workbench-context';
import { TransformResultsDialog } from './transform-results-dialog';
import { type WorkbenchDocument } from '../state/workspace';

describe('Transform output import dialog', () => {
  const results = [
    { id: 'primary', name: 'People', xml: '<people/>', schema: '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="people"/></xs:schema>' },
    { id: 'second', name: 'Other', xml: '<other/>', schema: '' },
  ];

  it('creates only checked outputs with their schemas, with one atomic workspace update', () => {
    const add = mockFunction();
    const close = mockFunction();
    render(<AddWorkbenchContext.Provider value={add}><TransformResultsDialog results={results} onClose={close} /></AddWorkbenchContext.Provider>);
    fireEvent.click(screen.getByLabelText('Include output 2'));
    fireEvent.change(screen.getByLabelText('Workbench name for output 1'), { target: { value: '  Edited people  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create workbenches' }));
    assertCalledTimes(add, 1, false);
    const benches: WorkbenchDocument[] = add.mock.calls[0][0];
    assertLength(benches, 1, false);
    assertEqual(benches[0].name, 'Edited people', false, false);
    assertEqual(benches[0].kind, 'xml', false, false);
    assertContains(benches[0].entries['schema-sculptor-schema-xml'], 'people');
    assertEqual(benches[0].entries['schema-sculptor-instance-xml'], '<people/>', false, false);
    assertEqual(add.mock.calls[0][1], false, false, false);
    assertCalledTimes(close, 1, false);
  });

  it('disables creation for empty selections and blank selected names; cancellation adds nothing', () => {
    const add = mockFunction();
    const close = mockFunction();
    render(<AddWorkbenchContext.Provider value={add}><TransformResultsDialog results={results} onClose={close} /></AddWorkbenchContext.Provider>);
    fireEvent.change(screen.getByLabelText('Workbench name for output 1'), { target: { value: ' ' } });
    assertDom(screen.getByRole('button', { name: 'Create workbenches' }), 'disabled', undefined, false);
    fireEvent.click(screen.getByLabelText('Include output 1'));
    assertDom(screen.getByRole('button', { name: 'Create workbenches' }), 'disabled', undefined, true);
    fireEvent.click(screen.getByLabelText('Include output 2'));
    assertDom(screen.getByRole('button', { name: 'Create workbenches' }), 'disabled', undefined, false);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    assertCalled(close, false);
    assertCalled(add, true);
  });

  it('does not add a partial set when any selected result is invalid', () => {
    const add = mockFunction();
    render(<AddWorkbenchContext.Provider value={add}><TransformResultsDialog
      results={[results[0], { ...results[1], xml: '<broken>' }]} onClose={mockFunction()} /></AddWorkbenchContext.Provider>);
    fireEvent.click(screen.getByRole('button', { name: 'Create workbenches' }));
    assertDom(screen.getByRole('alert'), 'text-content', 'Invalid XML', false);
    assertCalled(add, true);
  });
});
