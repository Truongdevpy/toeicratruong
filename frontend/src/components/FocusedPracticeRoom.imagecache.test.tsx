// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import React from 'react';
import { FocusedPracticeRoom } from './FocusedPracticeRoom';
import { SettingsProvider } from '../context/SettingsContext';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 99999, role: 'vip' } }) }));

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
});

afterEach(cleanup);

describe('FocusedPracticeRoom graphic image caching & rendering', () => {
  it('renders cached graphic image for Part 3 graphic question', () => {
    const questions = [
      {
        id: 'dau_crack_q65',
        question_number: 65,
        part: 3,
        question_text: 'Look at the graphic. Which coupon will the man use?',
        options: { A: 'Coupon 1', B: 'Coupon 2', C: 'Coupon 3', D: 'Coupon 4' },
        correct_answer: 'B',
        audio_url: '/dautoeic_media/p3/audio.mp3',
        image_url: '/media/cache/images/37741d92f070bd161e19.webp',
      },
      {
        id: 'dau_crack_q66',
        question_number: 66,
        part: 3,
        question_text: 'What does the woman check?',
        options: { A: 'An invoice', B: 'A calendar', C: 'A schedule', D: 'A receipt' },
        correct_answer: 'A',
        audio_url: '/dautoeic_media/p3/audio.mp3',
        image_url: '/media/cache/images/37741d92f070bd161e19.webp',
      },
    ] as any[];

    const { container } = render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Crack TOEIC Vol 1 - Test 10 - Luyện tập"
          partNumber={3}
          levelKey="level-1"
          questions={questions}
          onExit={() => {}}
        />
      </SettingsProvider>
    );

    const img = container.querySelector('img');
    expect(img).toBeTruthy();
    expect(img?.getAttribute('src')).toBe('/media/cache/images/37741d92f070bd161e19.webp');
  });
});
