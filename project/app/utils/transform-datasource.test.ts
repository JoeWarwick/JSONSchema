import { afterEach, describe, it } from 'node:test';
import { assertContains, assertEqual, assertPartial, assertRejects , mockFunction} from '~/test/node-test-helpers';
import { createWorkbench } from '../state/workspace';
import { datasourceRevision, isXmlDatasource, readApiResponse, schemaRoots, snapshotDatasource } from './transform-datasource';
import { parseMarkup } from './markup';

describe('Transform workspace datasources', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });

  it('takes an independent XML snapshot and detects changes without mutating the workbench', async () => {
    const bench = createWorkbench('xml', 'source', 'Orders');
    bench.entries['schema-sculptor-instance-xml'] = '<orders><number>1</number></orders>';
    const revision = datasourceRevision(bench);
    const snapshot = await snapshotDatasource(bench);
    bench.entries['schema-sculptor-instance-xml'] = '<orders><number>2</number></orders>';
    assertContains(snapshot.xml, '>1<');
    assertEqual(snapshot.revision, revision, false, false);
    assertEqual(datasourceRevision(bench), revision, false, true);
  });

  it('generates XSD-only samples with an explicitly selected root', async () => {
    const bench = createWorkbench('xml', 'schema', 'Order schema');
    const xsd = '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="order" type="xs:string"/><xs:element name="invoice" type="xs:string"/><xs:element name="abstractRoot" abstract="true"/></xs:schema>';
    bench.entries['schema-sculptor-schema-xml'] = JSON.stringify(parseMarkup(xsd, 'xml'));
    assertEqual(schemaRoots(xsd), ['order', 'invoice'], true, false);
    const fetchMock = mockFunction<(...args: Parameters<typeof fetch>) => Promise<Response>>(async () => ({
      ok: true, status: 200, text: async () => '{"xml":"<invoice/>"}',
    } as Response));
    global.fetch = fetchMock;
    const snapshot = await snapshotDatasource(bench, 'invoice');
    assertEqual(snapshot.rootElement, 'invoice', false, false);
    assertEqual(snapshot.xml, '<invoice/>', false, false);
    assertPartial(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)), { rootElementName: 'invoice' }, false);
    assertEqual(bench.entries['schema-sculptor-instance-xml'], undefined, false, false);
  });

  it('keeps saved XML selectable regardless of the current editor language or original workbench kind', async () => {
    for (const kind of ['xml', 'json', 'yaml'] as const) {
      const bench = createWorkbench(kind, kind, kind);
      bench.entries['schema-sculptor-markup-language'] = 'json';
      bench.entries['schema-sculptor-instance-xml'] = '<orders/>';
      assertEqual(isXmlDatasource(bench), true, false, false);
      assertEqual((await snapshotDatasource(bench)).xml, '<orders/>', false, false);
    }
    for (const kind of ['erd', 'transform'] as const) {
      const bench = createWorkbench(kind, kind, kind);
      bench.entries['schema-sculptor-instance-xml'] = '<orders/>';
      assertEqual(isXmlDatasource(bench), false, false, false);
    }
  });

  it('recognizes saved XSD even when another language is active', () => {
    const bench = createWorkbench('json', 'schema', 'Schema');
    bench.entries['schema-sculptor-schema-xml'] = JSON.stringify(parseMarkup(
      '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="order" type="xs:string"/></xs:schema>', 'xml',
    ));
    assertEqual(isXmlDatasource(bench), true, false, false);
  });

  it('explicitly rejects unsupported sources and empty XSDs', async () => {
    assertEqual(isXmlDatasource(createWorkbench('json', 'json', 'JSON')), false, false, false);
    await assertRejects(snapshotDatasource(createWorkbench('json', 'json', 'JSON')), 'XML/XSD');
    await assertRejects(snapshotDatasource(createWorkbench('xml', 'empty', 'Empty')), 'sample XML');
  });

  it('reports service Problem Details and non-JSON proxy errors', async () => {
    await assertRejects(readApiResponse({
      ok: false, status: 400, text: async () => '{"detail":"Invalid XSD"}',
    } as Response), 'Invalid XSD');
    await assertRejects(readApiResponse({
      ok: false, status: 502, text: async () => '<html>Bad gateway</html>',
    } as Response), '.NET API');
  });
});
