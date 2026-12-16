import { describe, it } from 'node:test';
import { assertCalledWith, assertDom, assertEqual, mockFunction, stringMatching } from '~/test/node-test-helpers';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderSimpleValueInput } from './xml-instance-value-input';

describe('renderSimpleValueInput schema widgets', () => {
  it('uses the HTML editor for HTML fields', () => {
    render(renderSimpleValueInput('html', 'text', '<p>Copy</p>', mockFunction()));

    assertDom(screen.getByRole('textbox', { name: 'HTML content' }), 'attribute', ['aria-placeholder', '<!-- Enter HTML here -->'], false);
  });

  it('edits HTML in the WYSIWYG surface and emits controlled content immediately', async () => {
    const onChange = mockFunction();
    const { rerender } = render(renderSimpleValueInput('html', 'text', '<p>Copy</p>', onChange));
    const editor = screen.getByRole('textbox', { name: 'HTML content' });

    await waitFor(() => assertDom(editor, 'text-content', 'Copy', false));
    editor.innerHTML = '<p>Updated</p>';
    fireEvent.input(editor);

    assertCalledWith(onChange, ['<p>Updated</p>'], false, -1);
    rerender(renderSimpleValueInput('html', 'text', '', onChange));
    await waitFor(() => assertDom(editor, 'empty', undefined, false));
  });

  it('uses a URL input for annotated URL fields', () => {
    render(renderSimpleValueInput('url', 'text', 'https://example.test', mockFunction()));

    assertDom(screen.getByDisplayValue('https://example.test'), 'attribute', ['type', 'url'], false);
  });

  it('allows the date picker to inherit the active color scheme', () => {
    render(renderSimpleValueInput(null, 'date', '2026-12-14', mockFunction()));
    const input = screen.getByDisplayValue('2026-12-14');

    assertDom(input, 'attribute', ['type', 'date'], false);
    assertEqual((input as HTMLInputElement).style.colorScheme, '', false, false);
  });

  it('validates URL widget values against the HTTP(S) pattern', () => {
    const onChange = mockFunction();
    render(renderSimpleValueInput('url', 'text', 'not a URL', onChange));
    const input = screen.getByDisplayValue('not a URL');

    assertDom(input, 'attribute', ['pattern', 'https?://[^\\s]+'], false);
    assertDom(input, 'attribute', ['aria-invalid', 'true'], false);
    assertDom(screen.getByRole('alert'), 'text-content', 'valid HTTP or HTTPS URL', false);

    fireEvent.change(input, { target: { value: 'https://example.test/page' } });
    assertCalledWith(onChange, ['https://example.test/page'], false);
  });

  it('accepts supported image files as data URLs', async () => {
    const onChange = mockFunction();
    render(renderSimpleValueInput('image', 'text', '', onChange));
    const file = new File([new Uint8Array([1, 2, 3])], 'cover.png', { type: 'image/png' });

    fireEvent.change(screen.getByLabelText('Upload image'), {
      target: { files: [file] },
    });

    await waitFor(() => assertCalledWith(onChange, [stringMatching(/^data:image\/png;base64,/)], false));
  });
});
