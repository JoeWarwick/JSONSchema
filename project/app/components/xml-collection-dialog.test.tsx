import { describe, it } from 'node:test';
import { assertCalled, assertCalledTimes, assertCalledWith, assertContains, assertDom, assertEqual, mockFunction } from '~/test/node-test-helpers';
import { fireEvent, render, screen } from '@testing-library/react';
import { AddWorkbenchContext } from '../state/workbench-context';
import { XmlCollectionDialog } from './xml-collection-dialog';
import { datasourceSchema } from '../utils/transform-datasource';

describe('XML collection dialog', () => {
  it('allows choosing an XSD-only root and creates a new workbench with a repeatable record', () => {
    const add = mockFunction();
    const close = mockFunction();
    const schema = '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="person" type="xs:string"/><xs:element name="employee" type="xs:string"/></xs:schema>';
    render(<AddWorkbenchContext.Provider value={add}>
      <XmlCollectionDialog input={{ xml: '', schema }} onClose={close} />
    </AddWorkbenchContext.Provider>);
    fireEvent.change(screen.getByLabelText('Record element'), { target: { value: 'employee' } });
    fireEvent.change(screen.getByLabelText('Collection root name'), { target: { value: 'employees' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create collection' }));
    assertCalledTimes(add, 1, false);
    const [bench, activate] = add.mock.calls[0];
    assertEqual(activate, true, false, false);
    assertEqual(bench.name, 'employees', false, false);
    assertContains(datasourceSchema(bench), 'name="employee"');
    assertContains(datasourceSchema(bench), 'maxOccurs="unbounded"');
    assertCalledTimes(close, 1, false);
  });

  it('shows conversion errors without creating a workbench and supports cancelling', () => {
    const add = mockFunction();
    const close = mockFunction();
    render(<AddWorkbenchContext.Provider value={add}>
      <XmlCollectionDialog input={{ xml: '<person/>', schema: '' }} onClose={close} />
    </AddWorkbenchContext.Provider>);
    assertDom(screen.getByLabelText('Record element'), 'disabled', undefined, false);
    fireEvent.change(screen.getByLabelText('Collection root name'), { target: { value: 'bad:name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create collection' }));
    assertDom(screen.getByRole('alert'), 'text-content', 'no prefix', false);
    assertCalled(add, true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    assertCalled(close, false);
  });

  it('validates both collections before adding either and submits them as one workspace update', () => {
    const add = mockFunction();
    const close = mockFunction();
    const created = mockFunction();
    render(<AddWorkbenchContext.Provider value={add}>
      <XmlCollectionDialog input={{ xml: '<person/>', schema: '' }}
        targetInput={{ xml: '<employee/>', schema: '' }} onPairCreated={created} onClose={close} />
    </AddWorkbenchContext.Provider>);
    fireEvent.change(screen.getByLabelText('Target collection root name'), { target: { value: 'invalid:name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create collections' }));
    assertDom(screen.getByRole('alert'), 'text-content', 'no prefix', false);
    assertCalled(add, true);
    assertCalled(created, true);
    assertCalled(close, true);
    fireEvent.change(screen.getByLabelText('Target collection root name'), { target: { value: 'employees' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create collections' }));
    assertCalledTimes(add, 1, false);
    const [benches, activate] = add.mock.calls[0];
    assertEqual(activate, false, false, false);
    assertEqual(benches.map((bench: { name: string }) => bench.name), ['persons', 'employees'], true, false);
    assertEqual(benches[0].entries['schema-sculptor-instance-xml'], '<persons><person/></persons>', false, false);
    assertEqual(benches[1].entries['schema-sculptor-instance-xml'], '<employees><employee/></employees>', false, false);
    assertCalledWith(created, [...benches], false);
  });

  it('cancels paired creation without modifying the workspace', () => {
    const add = mockFunction();
    const close = mockFunction();
    render(<AddWorkbenchContext.Provider value={add}>
      <XmlCollectionDialog input={{ xml: '<person/>', schema: '' }}
        targetInput={{ xml: '<employee/>', schema: '' }} onClose={close} />
    </AddWorkbenchContext.Provider>);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    assertCalled(add, true);
    assertCalledTimes(close, 1, false);
  });
});
