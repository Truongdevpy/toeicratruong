// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsProvider, useSettings } from './SettingsContext';

function ThemeToggle() {
  const { settings, updateSettings } = useSettings();
  return <button onClick={() => updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}>
    {settings.theme}
  </button>;
}

describe('settings theme synchronization', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = '';
  });

  afterEach(() => {
    cleanup();
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = '';
  });

  it('applies a persisted dark theme after remount and clears it when switched to light', () => {
    const themeMeta = document.createElement('meta');
    themeMeta.name = 'theme-color';
    document.head.appendChild(themeMeta);
    localStorage.setItem('toeic_global_app_settings_v1', JSON.stringify({ theme: 'dark' }));
    const view = render(<SettingsProvider><ThemeToggle /></SettingsProvider>);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(themeMeta.content).toBe('#0C111D');

    view.unmount();
    render(<SettingsProvider><ThemeToggle /></SettingsProvider>);
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'dark' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(themeMeta.content).toBe('#FAF8F4');
    themeMeta.remove();
  });
});
