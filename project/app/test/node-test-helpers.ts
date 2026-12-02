import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { isDeepStrictEqual } from 'node:util';

type TestFunction = (...args: any[]) => any;
type MockCall = { arguments: unknown[]; error: unknown; result: unknown };
type MockContext = {
  calls: MockCall[];
  mockImplementation: (implementation: TestFunction) => void;
  mockImplementationOnce: (implementation: TestFunction) => void;
  resetCalls: () => void;
  restore: () => void;
};
type CompatibleMock<T extends TestFunction> = T & {
  mock: {
    calls: Parameters<T>[];
    results: Array<{ type: string; value: unknown }>;
    mockImplementation: (implementation: T) => CompatibleMock<T>;
    mockImplementationOnce: (implementation: T) => CompatibleMock<T>;
    resetCalls: () => void;
    restore: () => void;
  };
  mockImplementation: (implementation: T) => CompatibleMock<T>;
  mockImplementationOnce: (implementation: T) => CompatibleMock<T>;
  mockReturnValue: (value: ReturnType<T>) => CompatibleMock<T>;
  mockReturnValueOnce: (value: ReturnType<T>) => CompatibleMock<T>;
  mockResolvedValue: (value: Awaited<ReturnType<T>>) => CompatibleMock<T>;
  mockResolvedValueOnce: (value: Awaited<ReturnType<T>>) => CompatibleMock<T>;
  mockRejectedValue: (value: unknown) => CompatibleMock<T>;
  mockRejectedValueOnce: (value: unknown) => CompatibleMock<T>;
};
type Mockable = { mock: { calls: unknown[][] } };

const contexts = new Set<MockContext>();
const marker = Symbol('node-test-assertion');

function exposeMock<T extends TestFunction>(fn: TestFunction): CompatibleMock<T> {
  const native = fn as TestFunction & { mock: MockContext };
  const context = native.mock;
  contexts.add(context);
  const oneTimeImplementations: T[] = [];
  const exposed = function (this: unknown, ...args: unknown[]) {
    const implementation = oneTimeImplementations.shift();
    if (implementation) context.mockImplementationOnce(implementation);
    return Reflect.apply(native, this, args);
  };

  Object.defineProperty(exposed, 'mock', {
    configurable: true,
    get: () => ({
      calls: context.calls.map((call) => call.arguments),
      results: context.calls.map((call) => ({
        type: call.error === undefined ? 'return' : 'throw',
        value: call.error ?? call.result,
      })),
      mockImplementation: (implementation: T) => {
        context.mockImplementation(implementation);
        return exposed as CompatibleMock<T>;
      },
      mockImplementationOnce: (implementation: T) => {
        oneTimeImplementations.push(implementation);
        return exposed as CompatibleMock<T>;
      },
      resetCalls: context.resetCalls.bind(context),
      restore: context.restore.bind(context),
    }),
  });

  const setImplementation = (implementation: TestFunction, once = false) => {
    if (once) oneTimeImplementations.push(implementation as T);
    else context.mockImplementation(implementation);
    return exposed as CompatibleMock<T>;
  };
  Object.assign(exposed, {
    mockImplementation: (implementation: T) => setImplementation(implementation),
    mockImplementationOnce: (implementation: T) => setImplementation(implementation, true),
    mockReturnValue: (value: ReturnType<T>) => setImplementation(() => value),
    mockReturnValueOnce: (value: ReturnType<T>) => setImplementation(() => value, true),
    mockResolvedValue: (value: Awaited<ReturnType<T>>) => setImplementation(() => Promise.resolve(value)),
    mockResolvedValueOnce: (value: Awaited<ReturnType<T>>) =>
      setImplementation(() => Promise.resolve(value), true),
    mockRejectedValue: (value: unknown) => setImplementation(() => Promise.reject(value)),
    mockRejectedValueOnce: (value: unknown) =>
      setImplementation(() => Promise.reject(value), true),
  });

  return exposed as CompatibleMock<T>;
}

export function mockFunction<T extends TestFunction = TestFunction>(
  implementation?: T,
): CompatibleMock<T> {
  return exposeMock<T>(mock.fn(implementation));
}

type FunctionKey<T> = {
  [K in keyof T]-?: T[K] extends TestFunction ? K : never;
}[keyof T];

export function mockMethod<T extends object, K extends FunctionKey<T>>(
  target: T,
  key: K,
): CompatibleMock<Extract<T[K], TestFunction>> {
  return exposeMock<Extract<T[K], TestFunction>>(mock.method(target, key as never));
}

export function clearMockCalls(): void {
  for (const context of contexts) context.resetCalls();
}

export function restoreMocks(): void {
  mock.restoreAll();
  contexts.clear();
}

export function enableFakeTimers(): void {
  mock.timers.enable();
  if (typeof window !== 'undefined') {
    window.setTimeout = globalThis.setTimeout as typeof window.setTimeout;
    window.clearTimeout = globalThis.clearTimeout;
    window.setInterval = globalThis.setInterval as typeof window.setInterval;
    window.clearInterval = globalThis.clearInterval;
    window.setImmediate = globalThis.setImmediate as typeof window.setImmediate;
    window.clearImmediate = globalThis.clearImmediate;
  }
}

export function runPendingTimers(): void {
  mock.timers.runAll();
}

export function useRealTimers(): void {
  mock.timers.reset();
  if (typeof window !== 'undefined' && realWindowTimers) {
    window.setTimeout = realWindowTimers.setTimeout;
    window.clearTimeout = realWindowTimers.clearTimeout;
    window.setInterval = realWindowTimers.setInterval;
    window.clearInterval = realWindowTimers.clearInterval;
    window.setImmediate = realWindowTimers.setImmediate;
    window.clearImmediate = realWindowTimers.clearImmediate;
  }
}

const realWindowTimers = typeof window === 'undefined'
  ? undefined
  : {
      setTimeout: window.setTimeout,
      clearTimeout: window.clearTimeout,
      setInterval: window.setInterval,
      clearInterval: window.clearInterval,
      setImmediate: window.setImmediate,
      clearImmediate: window.clearImmediate,
    };

function assertionMarker(type: string, value?: unknown) {
  return { [marker]: type, value };
}

export const any = (type: unknown) => assertionMarker('any', type);
export const anything = () => assertionMarker('anything');
export const arrayContaining = (value: unknown) => assertionMarker('arrayContaining', value);
export const objectContaining = (value: unknown) => assertionMarker('objectContaining', value);
export const stringMatching = (value: RegExp | string) => assertionMarker('stringMatching', value);

function matches(actual: unknown, expected: unknown, partial = false): boolean {
  if (expected && typeof expected === 'object' && marker in expected) {
    const item = expected as { [marker]: string; value?: unknown };
    if (item[marker] === 'anything') return actual !== null && actual !== undefined;
    if (item[marker] === 'any') {
      const type = item.value;
      if (type === String) return typeof actual === 'string' || actual instanceof String;
      if (type === Number) return typeof actual === 'number' || actual instanceof Number;
      if (type === Boolean) return typeof actual === 'boolean' || actual instanceof Boolean;
      if (type === Function) return typeof actual === 'function';
      return typeof type === 'function' && actual instanceof type;
    }
    if (item[marker] === 'stringMatching') {
      const pattern = item.value;
      return typeof actual === 'string' &&
        (pattern instanceof RegExp ? (pattern.lastIndex = 0, pattern.test(actual)) : actual.includes(String(pattern)));
    }
    if (item[marker] === 'arrayContaining') {
      return Array.isArray(actual) && Array.isArray(item.value) &&
        item.value.every((expectedItem) => actual.some((value) => matches(value, expectedItem)));
    }
    if (item[marker] === 'objectContaining') return matches(actual, item.value, true);
  }

  if (expected && typeof expected === 'object' && actual && typeof actual === 'object') {
    if (Array.isArray(expected)) {
      return Array.isArray(actual) &&
        actual.length === expected.length &&
        expected.every((value, index) => matches(actual[index], value, partial));
    }
    const expectedPrototype = Object.getPrototypeOf(expected);
    const actualPrototype = Object.getPrototypeOf(actual);
    const expectedIsPlainObject = expectedPrototype === Object.prototype || expectedPrototype === null;
    const actualIsPlainObject = actualPrototype === Object.prototype || actualPrototype === null;
    if (!partial && (!expectedIsPlainObject || !actualIsPlainObject)) {
      return isDeepStrictEqual(actual, expected);
    }
    const expectedEntries = Object.entries(expected).filter(([, value]) => value !== undefined);
    const actualEntries = Object.entries(actual).filter(([, value]) => value !== undefined);
    return (partial || actualEntries.length === expectedEntries.length) &&
      expectedEntries.every(([key, value]) =>
        key in actual && matches((actual as Record<string, unknown>)[key], value, partial));
  }

  return isDeepStrictEqual(actual, expected);
}

export function assertPartial(actual: unknown, expected: unknown, negate = false): void {
  assert.equal(matches(actual, expected, true), !negate);
}

export function assertEqual(
  actual: unknown,
  expected: unknown,
  deep = false,
  negate = false,
): void {
  const found = deep
    ? matches(actual, expected)
    : Object.is(actual, expected);
  assert.equal(found, !negate);
}

export async function assertResolves(
  promise: Promise<unknown>,
  assertion: (value: unknown) => void,
): Promise<void> {
  assertion(await promise);
}

export function assertContains(actual: unknown, expected: unknown, negate = false): void {
  const found = typeof actual === 'string'
    ? actual.includes(String(expected))
    : Array.isArray(actual)
      ? actual.some((value) => matches(value, expected))
      : actual instanceof Set
        ? [...actual].some((value) => matches(value, expected))
        : false;
  assert.equal(found, !negate);
}

export function assertMatches(actual: unknown, expected: RegExp | string, negate = false): void {
  const found = expected instanceof RegExp
    ? (expected.lastIndex = 0, expected.test(String(actual)))
    : String(actual).includes(expected);
  assert.equal(found, !negate);
}

export function assertProperty(
  actual: unknown,
  property: string | string[],
  expected?: unknown,
  negate = false,
  hasExpected = false,
): void {
  const keys = Array.isArray(property) ? property : property.split('.');
  let value: any = actual;
  let exists = value !== null && value !== undefined;
  for (const key of keys) {
    exists = exists && key in Object(value);
    value = exists ? value[key] : undefined;
  }
  const found = exists && (!hasExpected || matches(value, expected));
  assert.equal(found, !negate);
}

export function assertBoolean(actual: unknown, expected: boolean, negate = false): void {
  assert.equal(Boolean(actual), negate ? !expected : expected);
}

export function assertLength(actual: unknown, expected: number, negate = false): void {
  const length = (actual as { length?: number } | null | undefined)?.length;
  if (negate) assert.notEqual(length, expected);
  else assert.equal(length, expected);
}

export function assertComparison(
  actual: unknown,
  expected: unknown,
  operator: '>' | '>=' | '<' | '<=',
  negate = false,
): void {
  const left = Number(actual);
  const right = Number(expected);
  const result = operator === '>' ? left > right
    : operator === '>=' ? left >= right
      : operator === '<' ? left < right
        : left <= right;
  assert.equal(result, !negate);
}

export function assertInstance(
  actual: unknown,
  expected: abstract new (...args: any[]) => unknown,
  negate = false,
): void {
  assert.equal(actual instanceof (expected as any), !negate);
}

export function assertCalled(fn: Mockable, negate = false): void {
  assert.equal(fn.mock.calls.length > 0, !negate);
}

export function assertCalledTimes(fn: Mockable, count: number, negate = false): void {
  if (negate) assert.notEqual(fn.mock.calls.length, count);
  else assert.equal(fn.mock.calls.length, count);
}

export function assertCalledWith(
  fn: Mockable,
  expected: unknown[],
  negate = false,
  callIndex?: number,
): void {
  const calls = fn.mock.calls;
  const candidates = callIndex === undefined
    ? calls
    : [calls.at(callIndex)].filter((call): call is unknown[] => call !== undefined);
  const found = candidates.some((call) => matches(call, expected));
  assert.equal(found, !negate);
}

export function assertThrows(fn: () => unknown, expected?: unknown, negate = false): void {
  let thrown = false;
  let error: unknown;
  try {
    fn();
  } catch (caught) {
    thrown = true;
    error = caught;
  }
  assert.equal(thrown, !negate);
  if (thrown && !negate && expected !== undefined) assertErrorMatches(error, expected);
}

export async function assertRejects(promise: Promise<unknown>, expected?: unknown): Promise<void> {
  let rejected = false;
  let error: unknown;
  try {
    await promise;
  } catch (caught) {
    rejected = true;
    error = caught;
  }
  assert.ok(rejected, 'Expected promise to reject');
  if (expected !== undefined) assertErrorMatches(error, expected);
}

function assertErrorMatches(error: unknown, expected: unknown): void {
  if (typeof expected === 'string') {
    const message = error instanceof Error ? error.message : String(error);
    assert.ok(message.includes(expected));
  } else if (expected instanceof RegExp) {
    assertMatches(error instanceof Error ? error.message : error, expected);
  } else if (typeof expected === 'function') {
    assert.ok(error instanceof expected);
  } else {
    assertPartial(error, expected);
  }
}

export function assertDom(
  element: Element | null | undefined,
  matcher: string,
  expected?: unknown,
  negate = false,
): void {
  let found = false;
  switch (matcher) {
    case 'in-document':
      found = !!element && element.ownerDocument.documentElement.contains(element);
      break;
    case 'text-content': {
      const content = element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      found = expected instanceof RegExp
        ? (expected.lastIndex = 0, expected.test(content))
        : content.includes(String(expected).replace(/\s+/g, ' ').trim());
      break;
    }
    case 'value': {
      const value = element instanceof HTMLSelectElement && element.multiple
        ? Array.from(element.selectedOptions, (option) => option.value)
        : element instanceof HTMLInputElement && element.type === 'number' && typeof expected === 'number'
          ? element.valueAsNumber
          : (element as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null)?.value;
      found = matches(value, expected);
      break;
    }
    case 'attribute': {
      if (!element || !Array.isArray(expected)) break;
      const [name, value] = expected;
      const actual = element.getAttribute(String(name));
      found = value === undefined
        ? element.hasAttribute(String(name))
        : value instanceof RegExp
          ? (value.lastIndex = 0, value.test(actual ?? ''))
          : actual === String(value);
      break;
    }
    case 'disabled':
      found = !!element && ('disabled' in element ? Boolean((element as HTMLButtonElement).disabled) : element.matches(':disabled'));
      break;
    case 'enabled':
      found = !!element && !('disabled' in element ? Boolean((element as HTMLButtonElement).disabled) : element.matches(':disabled'));
      break;
    case 'checked':
      found = !!element && (
        ('checked' in element && Boolean((element as HTMLInputElement).checked)) ||
        element.getAttribute('aria-checked') === 'true'
      );
      break;
    case 'focus':
      found = !!element && element.ownerDocument.activeElement === element;
      break;
    case 'style': {
      if (!element) break;
      const declarations = typeof expected === 'string'
        ? expected.split(';').map((rule) => rule.trim()).filter(Boolean).map((rule) => {
            const [property, ...value] = rule.split(':');
            return [property.trim(), value.join(':').trim()] as const;
          })
        : Object.entries(expected as Record<string, string>);
      const computed = element.ownerDocument.defaultView?.getComputedStyle(element);
      found = declarations.every(([property, value]) => {
        const cssProperty = property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
        const actual = (element as HTMLElement).style.getPropertyValue(cssProperty) || computed?.getPropertyValue(cssProperty) ||
          (computed as any)?.[property] || (element as HTMLElement).style?.[property as any];
        const expectedElement = element.ownerDocument.createElement('div');
        expectedElement.style.setProperty(cssProperty, value);
        const normalizedExpected =
          element.ownerDocument.defaultView?.getComputedStyle(expectedElement).getPropertyValue(cssProperty) ||
          expectedElement.style.getPropertyValue(cssProperty);
        return actual === value || actual === normalizedExpected;
      });
      break;
    }
    case 'empty': {
      const content = element?.textContent?.trim() ?? '';
      found = content.length === 0;
      break;
    }
    case 'visible': {
      if (!element) break;
      let current: Element | null = element;
      found = true;
      while (current && found) {
        const style = current.ownerDocument.defaultView?.getComputedStyle(current);
        found = !current.hasAttribute('hidden') &&
          style?.display !== 'none' &&
          style?.visibility !== 'hidden' &&
          style?.visibility !== 'collapse' &&
          style?.opacity !== '0';
        current = current.parentElement;
      }
      break;
    }
    case 'accessible-description': {
      if (!element) break;
      const ids = element.getAttribute('aria-describedby')?.split(/\s+/) ?? [];
      const content = ids
        .map((id) => element.ownerDocument.getElementById(id)?.textContent ?? '')
        .join(' ')
        .trim();
      found = expected === undefined ? content.length > 0 : content.includes(String(expected));
      break;
    }
  }
  assert.equal(found, !negate, `DOM assertion failed: ${matcher}`);
}

export function each(
  runner: (name: string, callback: (...args: any[]) => void | Promise<void>) => unknown,
  rows: unknown[],
) {
  return (name: string, callback: (...args: any[]) => void | Promise<void>) => {
    rows.forEach((row, index) => {
      const args = Array.isArray(row) ? row : [row];
      let argIndex = 0;
      const formatted = name.replace(/%([sdifjoO#])/g, (_match, token: string) => {
        if (token === '#') return String(index);
        const value = args[argIndex++];
        if (token === 'j' || token === 'o' || token === 'O') return JSON.stringify(value);
        return String(value);
      });
      runner(formatted, () => callback(...args));
    });
  };
}
