// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { LegalLinks, LegalPage, legalPages, MaintenancePage, type LegalPath } from './LegalPage';

afterEach(cleanup);

it('links each policy to its public route', () => {
  render(<LegalLinks />);
  for (const [path, content] of Object.entries(legalPages)) {
    expect(screen.getByRole('link', { name: content.title }).getAttribute('href')).toBe(path);
  }
});

it.each(Object.keys(legalPages) as LegalPath[])('renders public policy %s', path => {
  render(<LegalPage path={path} />);
  expect(screen.getByRole('heading', { level: 1, name: legalPages[path].title })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Trang chủ' }).getAttribute('href')).toBe('/');
});

it('has a way home from maintenance', () => {
  render(<MaintenancePage />);
  expect(screen.getByRole('heading', { name: 'Hệ thống đang bảo trì' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Về Trang chủ' }).getAttribute('href')).toBe('/');
});
