import { describe, it } from 'node:test';
import { assertEqual } from '~/test/node-test-helpers';
import { resolveInstanceChildData, resolveInstanceChildKey, synchronizeXmlChildOrder } from '../xml-instance-form.utils';

describe('resolveInstanceChildData', () => {
  it('resolves prefixed child names from the root instance wrapper', () => {
    const child = { '@attributes': { name: 'example' } };
    const instance = {
      'xsl:stylesheet': {
        template: child,
      },
    };

    assertEqual(resolveInstanceChildData('xsl:template', 'xsl:stylesheet', instance, true), child, false, false);
  });

  it('resolves root values wrapped by a namespaced document element', () => {
    const child = { '@attributes': { name: 'apply-templates' } };
    const instance = {
      'xsl:stylesheet': {
        'xsl:template': child,
      },
    };

    assertEqual(resolveInstanceChildData('xsl:template', 'xsl:stylesheet', instance, true), child, false, false);
    assertEqual(resolveInstanceChildData('template', 'xsl:stylesheet', instance, true), child, false, false);
  });

  it('does not unwrap non-root instance values', () => {
    const instance = {
      wrapper: {
        child: 'value',
      },
    };

    assertEqual(resolveInstanceChildData('child', 'wrapper', instance, false), undefined, false, false);
  });

  it('resolves nested prefixed fields without requiring parsed child-order metadata', () => {
    const child = { '#text': 'Main Street' };
    const instance = { 'tns:street': child };
    assertEqual(resolveInstanceChildData('street', 'tns:address', instance, false), child, false, false);
    assertEqual(resolveInstanceChildKey(instance, 'street'), 'tns:street', false, false);
    assertEqual(resolveInstanceChildKey(instance, 'tns:street'), 'tns:street', false, false);
  });

  it('prefers exact names and does not guess among multiple namespace matches', () => {
    const instance = { 'a:name': 'A', 'b:name': 'B' };
    assertEqual(resolveInstanceChildKey(instance, 'a:name'), 'a:name', false, false);
    assertEqual(resolveInstanceChildKey(instance, 'name'), undefined, false, false);
    assertEqual(resolveInstanceChildKey({ '@name': 'attribute' }, 'name'), undefined, false, false);
  });

  it('refreshes ordered occurrences from edited values without changing document order', () => {
    const current = {
      'tns:item': [{ '#text': 'One' }, { '#text': 'Updated' }],
      'tns:other': { '#text': 'Other' },
      __childrenInOrder: [
        { tagName: 'tns:item', value: { '#text': 'Old one' } },
        { tagName: 'tns:other', value: { '#text': 'Old other' } },
        { tagName: 'tns:item', value: { '#text': 'Old two' } },
      ],
    };
    synchronizeXmlChildOrder(current);
    assertEqual(current.__childrenInOrder.map(entry => entry.tagName), ['tns:item', 'tns:other', 'tns:item'], true, false);
    assertEqual(current.__childrenInOrder[0].value, current['tns:item'][0], false, false);
    assertEqual(current.__childrenInOrder[1].value, current['tns:other'], false, false);
    assertEqual(current.__childrenInOrder[2].value, current['tns:item'][1], false, false);
    assertEqual(resolveInstanceChildData('item', 'root', current, false), current['tns:item'], true, false);
  });
});
