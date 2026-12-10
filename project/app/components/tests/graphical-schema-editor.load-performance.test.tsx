import { describe, it } from 'node:test';
import { assertComparison } from '~/test/node-test-helpers';
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen } from '@testing-library/react';
import { GraphicalSchemaEditor } from '../graphical-schema-editor';
import { parseMarkup } from '../../utils/markup';

describe('GraphicalSchemaEditor load performance', () => {
  it('measures initial load time for a real XML schema', { timeout: 30000 }, async () => {
    const xsdPath = path.join(process.cwd(), 'public', 'schemas', 'autodb-v2.xsd');
    const xsd = fs.readFileSync(xsdPath, 'utf-8');
    const parsed = parseMarkup(xsd, 'xml');

    const start = performance.now();
    render(<GraphicalSchemaEditor schema={parsed as any} schemaLanguage="xml" onChange={() => {}} />);
    await screen.findByText('xs:schema');
    const duration = performance.now() - start;
    // eslint-disable-next-line no-console
    console.log(`GraphicalSchemaEditor initial graph load: ${duration.toFixed(1)} ms`);
    assertComparison(duration, 0, '>', false);
  });
});
