// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MockTestsPage } from './MockTestsPage';
import { SettingsProvider } from '../context/SettingsContext';

const authState = vi.hoisted(() => ({
  user: { id: 1, role: 'vip', name: 'Test User' } as any,
  profile: null,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => authState,
}));

vi.mock('../services/api', () => ({
  api: {
    getMockTests: vi.fn().mockResolvedValue([]),
    getTestById: vi.fn().mockResolvedValue(null),
    submitTest: vi.fn().mockResolvedValue({ total_score: 900 }),
  },
}));

describe('MockTestsPage Part 1 & Part 2 Transcript Guard', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    window.HTMLMediaElement.prototype.pause = vi.fn();
    window.HTMLMediaElement.prototype.load = vi.fn();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('hides audio transcript in Part 1 choices during exam taking', async () => {
    const q1 = {
      id: 'test-q1',
      part: 1,
      question_number: 1,
      question_text: 'Part 1 Đậu TOEIC #1',
      options: {
        A: "She's skiing down the side of a mountain.",
        B: "She's hiking up a hill in the snow.",
        C: "She's gathering some wood for a fire.",
        D: "She's riding a bike on a path.",
      },
      correct_answer: 'B',
      audio_url: 'https://example.com/audio1.mp3',
      image_url: 'https://example.com/image1.jpg',
    };

    localStorage.setItem(
      'toeic_active_exam_session_v2_1',
      JSON.stringify({
        testId: 'guard_test_1',
        testTitle: 'Guard Test 01',
        examMode: 'listening',
        questions: [q1],
        currentIndex: 0,
        answers: {},
        flagged: {},
        timeLeft: 'invalid',
        lastSavedAt: Date.now(),
      })
    );

    window.history.replaceState({}, '', '/mock-tests?test=guard_test_1');
    render(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    expect(await screen.findByText(/còn 45:00/)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục làm bài' }));
    const elements = await screen.findAllByText(/Question 1/i);
    expect(elements.length).toBeGreaterThan(0);
    expect(screen.queryByText('NaN:NaN')).toBeNull();

    // Audio transcript sentences must NOT be visible on the buttons
    expect(screen.queryByText("She's skiing down the side of a mountain.")).toBeNull();
    expect(screen.queryByText("She's hiking up a hill in the snow.")).toBeNull();
    expect(screen.queryByText("She's gathering some wood for a fire.")).toBeNull();
    expect(screen.queryByText("She's riding a bike on a path.")).toBeNull();

    // Instead, only (A), (B), (C), (D) should be shown
    expect(screen.getByText('(A)')).toBeDefined();
    expect(screen.getByText('(B)')).toBeDefined();
    expect(screen.getByText('(C)')).toBeDefined();
    expect(screen.getByText('(D)')).toBeDefined();
  });

  it('hides audio transcript in Part 2 question prompt and choices during exam taking', async () => {
    const q7 = {
      id: 'test-q7',
      part: 2,
      question_number: 7,
      question_text: 'Why are you driving to Boston this weekend?',
      options: {
        A: 'Probably a rental car.',
        B: 'I have to attend a trade show.',
        C: 'Around six in the morning.',
      },
      correct_answer: 'B',
      audio_url: 'https://example.com/audio7.mp3',
    };

    localStorage.setItem(
      'toeic_active_exam_session_v2_1',
      JSON.stringify({
        testId: 'guard_test_2',
        testTitle: 'Guard Test 02',
        examMode: 'listening',
        questions: [q7],
        currentIndex: 0,
        answers: {},
        flagged: {},
        timeLeft: 7200,
        lastSavedAt: Date.now(),
      })
    );

    window.history.replaceState({}, '', '/mock-tests?test=guard_test_2');
    render(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục làm bài' }));
    const elements = await screen.findAllByText(/Question 7/i);
    expect(elements.length).toBeGreaterThan(0);

    // Spoken question prompt must NOT be visible
    expect(screen.queryByText('Why are you driving to Boston this weekend?')).toBeNull();

    // Spoken choices must NOT be visible
    expect(screen.queryByText('Probably a rental car.')).toBeNull();
    expect(screen.queryByText('I have to attend a trade show.')).toBeNull();
    expect(screen.queryByText('Around six in the morning.')).toBeNull();

    // Instead, only (A), (B), (C) should be shown
    expect(screen.getByText('(A)')).toBeDefined();
    expect(screen.getByText('(B)')).toBeDefined();
    expect(screen.getByText('(C)')).toBeDefined();
    // Option D should not exist in Part 2
    expect(screen.queryByText('(D)')).toBeNull();
  });

  it('preserves printed question text and options for Part 5 reading questions', async () => {
    const q101 = {
      id: 'test-q101',
      part: 5,
      question_number: 101,
      question_text: 'The financial report will be submitted ______ Friday afternoon.',
      options: {
        A: 'before',
        B: 'until',
        C: 'during',
        D: 'between',
      },
      correct_answer: 'A',
    };

    localStorage.setItem(
      'toeic_active_exam_session_v2_1',
      JSON.stringify({
        testId: 'guard_test_5',
        testTitle: 'Guard Test 05',
        examMode: 'reading',
        questions: [q101],
        currentIndex: 0,
        answers: {},
        flagged: {},
        timeLeft: 7200,
        lastSavedAt: Date.now(),
      })
    );

    window.history.replaceState({}, '', '/mock-tests?test=guard_test_5');
    render(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục làm bài' }));
    const elements = await screen.findAllByText(/Question 101/i);
    expect(elements.length).toBeGreaterThan(0);

    // Part 5 must display question text and option texts
    expect(screen.getByText('The financial report will be submitted ______ Friday afternoon.')).toBeDefined();
    expect(screen.getByText('before')).toBeDefined();
    expect(screen.getByText('until')).toBeDefined();
    expect(screen.getByText('during')).toBeDefined();
    expect(screen.getByText('between')).toBeDefined();
  });
});
