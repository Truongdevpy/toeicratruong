// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach } from 'vitest';

const apiMock = vi.hoisted(() => ({
  getSurvey: vi.fn().mockResolvedValue({ survey: null }),
  skipOnboarding: vi.fn(),
  submitSurvey: vi.fn(),
}));

vi.mock('../services/api', () => ({ api: apiMock }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: null, profile: null, isInitializing: false, refreshMe: vi.fn() }),
}));

import { OnboardingSurveyPage } from './OnboardingSurveyPage';

afterEach(cleanup);

describe('OnboardingSurveyPage social links', () => {
  it('does not request private survey data for a guest visitor', async () => {
    render(<OnboardingSurveyPage onNavigate={vi.fn()} />);
    await screen.findByTestId('social-share-links');
    expect(apiMock.getSurvey).not.toHaveBeenCalled();
  });

  it('shows share icons below the survey callout', async () => {
    render(<OnboardingSurveyPage onNavigate={vi.fn()} />);
    expect(await screen.findByTestId('social-share-links')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Chia sẻ lên Zalo' })).toBeTruthy();
  });

  it('shows recognizable platform icons for the main survey source options', async () => {
    render(<OnboardingSurveyPage onNavigate={vi.fn()} />);
    expect(await screen.findByTestId('survey-source-icon-tiktok')).toBeTruthy();
    expect(screen.getByTestId('survey-source-icon-facebook')).toBeTruthy();
    expect(screen.getByTestId('survey-source-icon-youtube')).toBeTruthy();
  });

  it('shows an icon for every survey source option', async () => {
    render(<OnboardingSurveyPage onNavigate={vi.fn()} />);
    await screen.findByTestId('survey-source-icon-google');
    for (const testId of [
      'survey-source-icon-google',
      'survey-source-icon-friends',
      'survey-source-icon-school',
      'survey-source-icon-study-group',
      'survey-source-icon-other',
    ]) {
      expect(screen.getByTestId(testId)).toBeTruthy();
    }
  });
});
