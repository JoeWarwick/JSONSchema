import { beforeEach, describe, it } from 'node:test';
import { mock } from 'node:test';
import { assertCalled, assertCalledWith, assertDom, assertEqual, clearMockCalls, mockFunction, mockMethod } from '~/test/node-test-helpers';
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type {
  AuthSession,
  getAuthSession as GetAuthSession,
  googleRedirectUrl as GoogleRedirectUrl,
  submitAuth as SubmitAuth,
} from '../utils/auth-client';

const sessionMock = mockFunction<typeof GetAuthSession>();
const submitMock = mockFunction<typeof SubmitAuth>();
const googleRedirectUrlMock = mockFunction<typeof GoogleRedirectUrl>(() => '/');
const toast = { success: mockFunction() };

mock.module(new URL('../utils/auth-client.ts', import.meta.url).href, {
  namedExports: {
    getAuthSession: sessionMock,
    googleRedirectUrl: googleRedirectUrlMock,
    submitAuth: submitMock,
  },
});
mock.module('sonner', { namedExports: { toast } });

const { AccountDialog } = await import('./account-dialog');
const anonymous: AuthSession = { user: null, csrfToken: 'token', googleEnabled: false };
const signedIn: AuthSession = {
  ...anonymous, googleEnabled: true,
  user: { email: 'joe@example.com', emailConfirmed: true, hasPassword: true, hasGoogleLogin: true },
};

async function openAccount() {
  fireEvent.click(screen.getByRole('button', { name: 'Account' }));
  await waitFor(() => assertDom(screen.queryByText('Loading…'), 'in-document', undefined, true));
}

describe('Account dialog', () => {
  beforeEach(() => {
    clearMockCalls();
    sessionMock.mock.mockImplementation(() => Promise.resolve(anonymous));
    submitMock.mock.mockImplementation(() => Promise.resolve(null));
    window.history.replaceState(null, '', '/');
  });

  it('does not require the backend until opened and presents optional sign-in', async () => {
    render(<AccountDialog />);
    assertCalled(sessionMock, true);
    await openAccount();
    assertDom(screen.getByText(/Sign-in is optional for local editing/), 'in-document', undefined, false);
    assertDom(screen.getByText('Google sign-in is not configured on this server.'), 'in-document', undefined, false);
    assertDom(screen.queryByRole('button', { name: 'Continue with Google' }), 'in-document', undefined, true);
  });

  it('registers an account and directs the user to verify email without assuming sign-in', async () => {
    render(<AccountDialog />);
    await openAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'joe@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Correct-Horse-42!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register' }));
    await waitFor(() => assertCalledWith(submitMock, ['register', {
      email: 'joe@example.com', password: 'Correct-Horse-42!',
    }], false));
    assertDom(await screen.findByRole('status'), 'text-content', 'confirmation email', false);
    assertDom(screen.getByLabelText('Password'), 'value', '', false);
  });

  it('mounts a distinct registration form with password-generation and autofill hints', async () => {
    render(<AccountDialog />);
    await openAccount();
    const loginPassword = screen.getByLabelText('Password');
    const loginForm = loginPassword.closest('form');
    assertDom(loginPassword, 'attribute', ['autocomplete', 'current-password'], false);

    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
    const registerPassword = screen.getByLabelText('Password');
    assertEqual(registerPassword, loginPassword, false, true);
    assertEqual(registerPassword.closest('form'), loginForm, false, true);
    assertDom(registerPassword, 'attribute', ['id', 'account-register-password'], false);
    assertDom(registerPassword, 'attribute', ['name', 'new-password'], false);
    assertDom(registerPassword, 'attribute', ['autocomplete', 'new-password'], false);
    assertDom(registerPassword.closest('form'), 'attribute', ['autocomplete', 'on'], false);
    assertDom(screen.getByLabelText('Email'), 'attribute', ['name', 'username'], false);
    assertDom(screen.getByLabelText('Email'), 'attribute', ['autocomplete', 'username'], false);

    fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }));
    assertEqual(screen.getByLabelText('Password'), registerPassword, false, true);
    assertDom(screen.getByLabelText('Password'), 'attribute', ['autocomplete', 'current-password'], false);
  });

  it('shows an inline error when browser validation prevents registration', async () => {
    render(<AccountDialog />);
    await openAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'joe@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register' }));
    assertDom(await screen.findByRole('alert'), 'text-content', 'Not submitted. Password:', false);
    assertCalled(submitMock, true);
  });

  it('signs in and out without modifying local workbenches', async () => {
    localStorage.setItem('schema-sculptor-workspace-v1', 'unchanged');
    render(<AccountDialog />);
    await openAccount();
    sessionMock.mock.mockImplementation(() => Promise.resolve(signedIn));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'joe@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Correct-Horse-42!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => assertDom(screen.queryByRole('dialog'), 'in-document', undefined, true));
    assertCalledWith(toast.success, ['Signed in successfully.'], false);
    assertEqual(localStorage.getItem('schema-sculptor-workspace-v1'), 'unchanged', false, false);
    await openAccount();
    assertDom(await screen.findByText('Signed in as joe@example.com'), 'in-document', undefined, false);
    assertDom(screen.getByRole('heading', { name: 'Change password' }), 'in-document', undefined, false);
    assertDom(screen.getByLabelText('Current password'), 'value', '', false);
    assertDom(screen.getByLabelText('New password'), 'value', '', false);
    sessionMock.mock.mockImplementation(() => Promise.resolve(anonymous));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    assertDom(await screen.findByText(/You have signed out/), 'in-document', undefined, false);
    assertCalledWith(submitMock, ['logout', {}], false);
    assertEqual(localStorage.getItem('schema-sculptor-workspace-v1'), 'unchanged', false, false);
  });

  it('shows a Google sign-in confirmation without opening account settings', () => {
    window.history.replaceState(null, '', '/?auth=google-success&keep=yes');
    render(<AccountDialog />);
    assertCalledWith(toast.success, ['Google sign-in completed.'], false);
    assertDom(screen.queryByRole('dialog'), 'in-document', undefined, true);
    assertEqual(window.location.search, '?keep=yes', false, false);
  });

  it('surfaces failures and permits retry while leaving local editing available', async () => {
    const log = mockMethod(console, 'error').mock.mockImplementation(() => {});
    sessionMock.mock.mockImplementationOnce(() => Promise.reject(new Error('Connection refused')));
    render(<AccountDialog />);
    await openAccount();
    assertDom(screen.getByRole('alert'), 'text-content', 'Local editing and downloads still work', false);
    assertDom(screen.getByLabelText('Email'), 'disabled', undefined, true);
    assertDom(screen.getByLabelText('Password'), 'disabled', undefined, true);
    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
    assertDom(screen.getByRole('alert'), 'text-content', 'account service is unavailable', false);
    fireEvent.click(screen.getByLabelText('Email'));
    screen.getByLabelText('Email').focus();
    assertDom(screen.getByLabelText('Email'), 'focus', undefined, false);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'draft@example.com' } });
    screen.getByLabelText('Password').focus();
    assertDom(screen.getByLabelText('Password'), 'focus', undefined, false);
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Draft-Password-42!' } });
    assertDom(screen.getByRole('button', { name: 'Register' }), 'disabled', undefined, false);
    fireEvent.click(screen.getByRole('button', { name: 'Retry account connection' }));
    await waitFor(() => assertDom(screen.getByRole('button', { name: 'Register' }), 'disabled', undefined, true));
    assertDom(screen.getByLabelText('Email'), 'value', 'draft@example.com', false);
    assertDom(screen.getByLabelText('Password'), 'value', '', false);
    assertDom(screen.queryByRole('alert'), 'in-document', undefined, true);
    log.mock.restore();
  });

  it('consumes email verification credentials from history and requires explicit confirmation', async () => {
    window.history.replaceState(null, '', '/?auth=confirm-email&userId=user-id&token=secret&keep=yes');
    render(<AccountDialog />);
    await screen.findByRole('dialog');
    await waitFor(() => assertDom(screen.getByRole('button', { name: 'Verify email' }), 'disabled', undefined, true));
    assertEqual(window.location.search, '?keep=yes', false, false);
    assertCalled(submitMock, true);
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));
    assertDom(await screen.findByText('Your email is verified. You can now sign in.'), 'in-document', undefined, false);
    assertCalledWith(submitMock, ['confirm-email', { userId: 'user-id', token: 'secret' }], false);
  });

  it('uses the reset link email and token for password recovery', async () => {
    window.history.replaceState(null, '', '/?auth=reset-password&email=joe%40example.com&token=secret');
    render(<AccountDialog />);
    await waitFor(() => assertDom(screen.getByLabelText('New password'), 'disabled', undefined, true));
    assertDom(screen.getByLabelText('Email'), 'attribute', ['readonly'], false);
    assertEqual(window.location.search, '', false, false);
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Another-Horse-42!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    assertDom(await screen.findByText(/Your password has been reset/), 'in-document', undefined, false);
    assertCalledWith(submitMock, ['reset-password', {
      email: 'joe@example.com', token: 'secret', password: 'Another-Horse-42!',
    }], false);
  });

  it('requires a current password before unlinking and preserves the last login method', async () => {
    sessionMock.mock.mockImplementation(() => Promise.resolve(signedIn));
    render(<AccountDialog />);
    await openAccount();
    assertDom(screen.getByRole('button', { name: 'Unlink Google' }), 'disabled', undefined, false);
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'current-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlink Google' }));
    await waitFor(() => assertCalledWith(submitMock, ['google/unlink', { password: 'current-password' }], false));
  });

  it('does not allow a Google-only user to remove their last login method', async () => {
    sessionMock.mock.mockImplementation(() => Promise.resolve({
      ...signedIn,
      user: { email: 'joe@example.com', emailConfirmed: true, hasPassword: false, hasGoogleLogin: true },
    }));
    render(<AccountDialog />);
    await openAccount();
    assertDom(screen.getByRole('button', { name: 'Unlink Google' }), 'disabled', undefined, false);
    assertDom(screen.getByText('Set a password before unlinking your only sign-in method.'), 'in-document', undefined, false);
    assertDom(screen.getByRole('heading', { name: 'Set a password' }), 'in-document', undefined, false);
  });

  it('requests password recovery without claiming the account exists', async () => {
    render(<AccountDialog />);
    await openAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'joe@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset email' }));
    assertDom(await screen.findByText(/If this address belongs to a verified account/), 'in-document', undefined, false);
    assertCalledWith(submitMock, ['forgot-password', { email: 'joe@example.com' }], false);
  });

  it('keeps the account dialog open and preserves input after rejected credentials', async () => {
    const log = mockMethod(console, 'error').mock.mockImplementation(() => {});
    submitMock.mock.mockImplementationOnce(() => Promise.reject(new Error('Invalid email or password.')));
    render(<AccountDialog />);
    await openAccount();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'joe@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    assertDom(await screen.findByRole('alert'), 'text-content', 'Invalid email or password.', false);
    assertDom(screen.getByLabelText('Email'), 'value', 'joe@example.com', false);
    assertDom(screen.getByRole('button', { name: 'Sign in' }), 'disabled', undefined, true);
    log.mock.restore();
  });

  it('prevents duplicate submissions while waiting for the server', async () => {
    let finish: (() => void) | undefined;
    submitMock.mock.mockImplementation(() => new Promise(resolve => { finish = () => resolve(null); }));
    render(<AccountDialog />);
    await openAccount();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'joe@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Correct-Horse-42!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    assertDom(screen.getByRole('button', { name: 'Working...' }), 'disabled', undefined, false);
    assertDom(screen.getByLabelText('Password'), 'disabled', undefined, false);
    await act(async () => finish?.());
  });
});
