import { expect, it } from 'vitest';
import { apiErrorMessage } from './apiErrors';

it('formats FastAPI validation errors without including submitted secrets', () => {
  const message = apiErrorMessage({ detail: [
    { loc: ['body', 'password'], msg: 'String should have at least 8 characters', input: 'private-password' },
    { loc: ['body', 'email'], msg: 'Invalid email', input: 'private@example.com' },
  ] }, 'Fallback');
  expect(message).toBe('password: String should have at least 8 characters; email: Invalid email');
  expect(message).not.toContain('private');
  expect(message).not.toContain('[object Object]');
});

it('preserves server text and falls back for unexpected or empty payloads', () => {
  expect(apiErrorMessage({ detail: 'Email already exists' }, 'Fallback')).toBe('Email already exists');
  for (const payload of [null, {}, { detail: {} }, { detail: [null, { input: 'secret' }] }, { detail: '' }]) {
    expect(apiErrorMessage(payload, 'Fallback')).toBe('Fallback');
  }
});
