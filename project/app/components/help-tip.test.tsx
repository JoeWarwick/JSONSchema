import { describe, it } from 'node:test';
import { assertCalled, assertDom, mockFunction } from '~/test/node-test-helpers';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HelpTip } from './help-tip';

describe('HelpTip', () => {
  it('keeps guidance out of the flow and reveals it on keyboard focus with an accessible description', async () => {
    render(<HelpTip label="Mapping">Map leaf fields or repeating groups.</HelpTip>);
    const button = screen.getByRole('button', { name: 'Help: Mapping' });
    assertDom(button, 'text-content', '!', false);
    assertDom(button, 'attribute', ['type', 'button'], false);
    assertDom(screen.queryByText('Map leaf fields or repeating groups.'), 'in-document', undefined, true);
    fireEvent.focus(button);
    assertDom(await screen.findByRole('tooltip'), 'text-content', 'Map leaf fields or repeating groups.', false);
    assertDom(button, 'accessible-description', 'Map leaf fields or repeating groups.', false);
    fireEvent.keyDown(button, { key: 'Escape' });
    await waitFor(() => assertDom(screen.queryByRole('tooltip'), 'in-document', undefined, true));
  });

  it('does not submit a surrounding form and retains visible warnings', async () => {
    const submit = mockFunction(event => event.preventDefault());
    render(<form onSubmit={submit}>
      <HelpTip>Optional instructions</HelpTip>
      <p role="alert">Invalid schema</p>
      <p role="status">Source has changed</p>
    </form>);
    fireEvent.click(screen.getByRole('button', { name: 'Help' }));
    assertCalled(submit, true);
    assertDom(screen.getByRole('alert'), 'text-content', 'Invalid schema', false);
    assertDom(screen.getByRole('status'), 'text-content', 'Source has changed', false);
  });
});
