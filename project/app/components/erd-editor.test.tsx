import { describe, it } from 'node:test';
import { assertBoolean, assertCalled, assertCalledWith, assertDom, assertEqual, mockFunction, mockMethod, objectContaining } from '~/test/node-test-helpers';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ErdModel } from '../types/erd';
import { ErdEditor } from './erd-editor';

function createModel(tableIds: string[]): ErdModel {
  return {
    tables: tableIds.map((id) => ({
      id,
      name: id,
      clrName: id,
      columns: [],
      navigations: [],
    })),
    relationships: [],
    sourceFiles: [],
    diagnostics: [],
  };
}

describe('ErdEditor context menu', () => {
  it('opens the RHS editor for the entity selected through its context menu', async () => {
    render(<ErdEditor model={createModel(['Customer'])} />);

    fireEvent.contextMenu(document.querySelector('[data-id="Customer"]')!);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit entity' }));

    assertDom(screen.getByLabelText('Table name'), 'value', 'Customer', false);
  });

  it('deletes the context-menu target entity rather than the previously selected entity', async () => {
    const confirmSpy = mockMethod(window, 'confirm').mock.mockImplementation(() => true);
    let updatedModel: ErdModel | undefined;
    const onChange = mockFunction((nextModel: ErdModel) => { updatedModel = nextModel; });
    render(<ErdEditor model={createModel(['Customer', 'Order'])} onChange={onChange} />);

    fireEvent.click(document.querySelector('[data-id="Customer"]')!);
    fireEvent.contextMenu(document.querySelector('[data-id="Order"]')!);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete entity' }));

    await waitFor(() => assertCalled(onChange, false));
    assertEqual(updatedModel?.tables.map((table) => table.id), ['Customer'], true, false);
    confirmSpy.mock.restore();
  });

  it('adds an entity from the empty graph context menu and opens it in the RHS editor', async () => {
    let updatedModel = createModel([]);
    const onChange = mockFunction((nextModel: ErdModel) => { updatedModel = nextModel; });
    const { rerender } = render(<ErdEditor model={createModel([])} onChange={onChange} />);
    const pane = document.querySelector('.react-flow__pane');
    assertBoolean(pane, true, false);

    fireEvent.contextMenu(pane!, { button: 2 });
    fireEvent.click(await screen.findByRole('button', { name: 'Add entity' }));
    const viewport = document.querySelector('.react-flow__viewport');
    rerender(<ErdEditor model={updatedModel} onChange={onChange} />);

    assertDom(await screen.findByLabelText('Table name'), 'value', 'NewEntity', false);
    assertCalledWith(onChange, [objectContaining({
      tables: [objectContaining({ id: 'NewEntity', name: 'NewEntity' })],
    })], false);
    await waitFor(() => {
      assertDom(viewport, 'style', { transform: 'translate(0px,0px) scale(1)' }, true);
    });
  });
});
