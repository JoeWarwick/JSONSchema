import { after as afterAll, beforeEach, describe, it } from 'node:test';
import { assertCalledTimes, assertCalledWith, assertEqual, assertRejects, assertResolves, assertThrows, objectContaining , mockFunction} from '~/test/node-test-helpers';
import { AuthRequestError, getAuthSession, googleRedirectUrl, submitAuth } from './auth-client';

const anonymous = { user: null, googleEnabled: false, csrfToken: 'fresh-token' };

function response(body: unknown, status = 200, contentType = 'application/json'): Response {
  return {
    status, ok: status >= 200 && status < 300,
    headers: new Headers({ 'content-type': contentType }),
    json: async () => body,
  } as Response;
}

describe('account API client', () => {
  const originalFetch = global.fetch;
  const fetchMock = mockFunction<(...args: Parameters<typeof fetch>) => Promise<Response>>();

  beforeEach(() => {
    fetchMock.mock.resetCalls();
    global.fetch = fetchMock;
  });
  afterAll(() => { global.fetch = originalFetch; });

  it('fetches same-origin uncached sessions and validates the user shape', async () => {
    fetchMock.mock.mockImplementationOnce(() => Promise.resolve(response(anonymous)));
    assertEqual(await getAuthSession(), anonymous, true, false);
    assertCalledWith(fetchMock, ['/api/auth/session', objectContaining({
      credentials: 'same-origin', cache: 'no-store',
    })], false);
    fetchMock.mock.mockImplementationOnce(() => Promise.resolve(response({ ...anonymous, user: { email: 'test@example.com' } })));
    await assertRejects(getAuthSession(), 'invalid user');
    fetchMock.mock.mockImplementationOnce(() => Promise.resolve(response({ ...anonymous, csrfToken: '' })));
    await assertRejects(getAuthSession(), 'invalid session');
  });

  it('gets fresh CSRF tokens before mutations and sends credentials', async () => {
    fetchMock.mock.mockImplementationOnce(() => Promise.resolve(response(anonymous))).mock.mockImplementationOnce(() => Promise.resolve(response(null, 204)));
    await assertResolves(submitAuth('logout', {}), (resolvedValue) => assertEqual(resolvedValue, null, false, false));
    assertCalledWith(fetchMock, ['/api/auth/logout', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': 'fresh-token' },
      body: '{}',
    }], false, -1);
  });

  it('surfaces ProblemDetails including validation errors', async () => {
    fetchMock.mock.mockImplementationOnce(() => Promise.resolve(response(anonymous))).mock.mockImplementationOnce(() => Promise.resolve(response({
      title: 'Validation failed', errors: { password: ['Password is too short.'] },
    }, 400, 'application/problem+json')));
    await assertRejects(submitAuth('register', { email: 'test@example.com', password: 'short' }), 'Password is too short.');
  });

  it('does not submit when a session request fails, and rejects HTML fallback responses', async () => {
    fetchMock.mock.mockImplementationOnce(() => Promise.resolve(response({ detail: 'Too many requests.' }, 429)));
    await assertRejects(submitAuth('login', {}), AuthRequestError);
    assertCalledTimes(fetchMock, 1, false);
    fetchMock.mock.mockImplementationOnce(() => Promise.resolve(response(null, 200, 'text/html')));
    await assertRejects(getAuthSession(), 'unexpected response');
  });

  it('accepts only same-origin auth redirects', () => {
    assertEqual(googleRedirectUrl({ url: '/api/auth/google/challenge' }), `${window.location.origin}/api/auth/google/challenge`, false, false);
    assertThrows(() => googleRedirectUrl({ url: 'https://other.example/api/auth/callback' }), undefined, false);
    assertThrows(() => googleRedirectUrl({ url: 'javascript:alert(1)' }), undefined, false);
    assertThrows(() => googleRedirectUrl({ url: '/unrelated' }), undefined, false);
  });
});
