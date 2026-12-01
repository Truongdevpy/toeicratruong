// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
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

describe('MockTestsPage Passage & Audio Grouping', () => {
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

  it('renders all questions in the same Part 4 talk audio group simultaneously in the right column', async () => {
    const q98 = {
      id: 'q98',
      part: 4,
      question_number: 98,
      question_text: 'Where does the announcement take place?',
      options: { A: 'At an airport', B: 'At a train station', C: 'In a hotel', D: 'At a store' },
      correct_answer: 'A',
      audio_url: 'https://example.com/talk-98-100.mp3',
    };
    const q99 = {
      id: 'q99',
      part: 4,
      question_number: 99,
      question_text: 'What is the reason for the delay?',
      options: { A: 'Weather conditions', B: 'Mechanical problems', C: 'Traffic', D: 'Security check' },
      correct_answer: 'B',
      audio_url: 'https://example.com/talk-98-100.mp3',
    };
    const q100 = {
      id: 'q100',
      part: 4,
      question_number: 100,
      question_text: 'What service does the speaker tell the listener about?',
      options: { A: 'monthly payment option', B: 'A yearly safety inspection', C: 'A written progress report', D: 'A free lighting plan' },
      correct_answer: 'C',
      audio_url: 'https://example.com/talk-98-100.mp3',
    };

    // Seed active exam session with the 3 grouped questions
    localStorage.setItem(
      'toeic_active_exam_session_v2_1',
      JSON.stringify({
        testId: 'test_group_exam',
        testTitle: 'ETS Test 05 Exam',
        examMode: 'listening',
        questions: [q98, q99, q100],
        currentIndex: 0,
        answers: {},
        flagged: {},
        timeLeft: 2700,
        lastSavedAt: Date.now(),
      })
    );

    window.history.replaceState({}, '', '/mock-tests?test=test_group_exam');
    render(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục làm bài' }));
    // 1. Top header displays Questions 98–100 of 3
    expect(await screen.findByText(/Questions 98–100 of 3/)).toBeTruthy();

    // 2. Directions box mentions Questions 98 through 100
    expect(screen.getByText(/Directions: Questions 98 through 100 refer to the following talk\./)).toBeTruthy();

    // 3. Right column shows group summary badge: Part 4 · 3 câu hỏi liên quan (98–100)
    expect(screen.getByText(/Part 4 · 3 câu hỏi liên quan \(98–100\)/)).toBeTruthy();

    // 4. ALL 3 questions are rendered together in the right pane
    expect(screen.getByText('Where does the announcement take place?')).toBeTruthy();
    expect(screen.getByText('What is the reason for the delay?')).toBeTruthy();
    expect(screen.getByText('What service does the speaker tell the listener about?')).toBeTruthy();

    // 5. Selecting answers for each question independently works properly
    fireEvent.click(screen.getByText('At an airport'));
    fireEvent.click(screen.getByText('Mechanical problems'));
    fireEvent.click(screen.getByText('A written progress report'));

    // Check progress counter updates to 3/3
    expect(screen.getByText('3')).toBeTruthy();
  });

  it('renders all questions in the same Part 7 reading passage simultaneously', async () => {
    const passageText = 'Notice: All employees must submit expense reports by Friday 5 PM.';
    const q147 = {
      id: 'q147',
      part: 7,
      question_number: 147,
      question_text: 'What is the notice about?',
      options: { A: 'Expense reports', B: 'Vacation days', C: 'New staff', D: 'Office hours' },
      correct_answer: 'A',
      passage_text: passageText,
    };
    const q148 = {
      id: 'q148',
      part: 7,
      question_number: 148,
      question_text: 'When is the deadline?',
      options: { A: 'Wednesday', B: 'Thursday', C: 'Friday 5 PM', D: 'Saturday' },
      correct_answer: 'C',
      passage_text: passageText,
    };

    localStorage.setItem(
      'toeic_active_exam_session_v2_1',
      JSON.stringify({
        testId: 'test_p7_exam',
        testTitle: 'Part 7 Reading Exam',
        examMode: 'reading',
        questions: [q147, q148],
        currentIndex: 0,
        answers: {},
        flagged: {},
        timeLeft: 4500,
        lastSavedAt: Date.now(),
      })
    );

    window.history.replaceState({}, '', '/mock-tests?test=test_p7_exam');
    render(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục làm bài' }));
    // Header & directions
    expect(await screen.findByText(/Questions 147–148 of 2/)).toBeTruthy();
    expect(screen.getByText(/Directions: Questions 147 through 148 refer to the following passage/)).toBeTruthy();

    // Both questions rendered together
    expect(screen.getByText('What is the notice about?')).toBeTruthy();
    expect(screen.getByText('When is the deadline?')).toBeTruthy();
  });

  it('navigates seamlessly across question groups using next group button and shortcuts', async () => {
    // 2 groups of Part 3 conversation questions: Group 1 (31, 32, 33), Group 2 (34, 35, 36)
    const group1 = [31, 32, 33].map((num) => ({
      id: `q${num}`,
      part: 3,
      question_number: num,
      question_text: `Conversation 1 Question ${num}?`,
      options: { A: 'Alpha', B: 'Beta', C: 'Gamma', D: 'Delta' },
      correct_answer: 'A',
      passage_id: 'conv_1',
      audio_url: 'https://example.com/conv-1.mp3',
    }));

    const group2 = [34, 35, 36].map((num) => ({
      id: `q${num}`,
      part: 3,
      question_number: num,
      question_text: `Conversation 2 Question ${num}?`,
      options: { A: 'One', B: 'Two', C: 'Three', D: 'Four' },
      correct_answer: 'B',
      passage_id: 'conv_2',
      audio_url: 'https://example.com/conv-2.mp3',
    }));

    localStorage.setItem(
      'toeic_active_exam_session_v2_1',
      JSON.stringify({
        testId: 'test_p3_exam',
        testTitle: 'Part 3 Exam',
        examMode: 'listening',
        questions: [...group1, ...group2],
        currentIndex: 0,
        answers: {},
        flagged: {},
        timeLeft: 1800,
        lastSavedAt: Date.now(),
      })
    );

    window.history.replaceState({}, '', '/mock-tests?test=test_p3_exam');
    render(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục làm bài' }));
    // Initial group: Questions 31–33
    expect(await screen.findByText(/Questions 31–33 of 6/)).toBeTruthy();
    expect(screen.getByText('Conversation 1 Question 31?')).toBeTruthy();
    expect(screen.getByText('Conversation 1 Question 32?')).toBeTruthy();
    expect(screen.getByText('Conversation 1 Question 33?')).toBeTruthy();

    // Click Next Group button ("Đoạn tiếp theo")
    const nextGroupBtn = screen.getByRole('button', { name: /Đoạn tiếp theo/ });
    fireEvent.click(nextGroupBtn);

    // Now on Group 2: Questions 34–36
    expect(await screen.findByText(/Questions 34–36 of 6/)).toBeTruthy();
    expect(screen.getByText('Conversation 2 Question 34?')).toBeTruthy();
    expect(screen.getByText('Conversation 2 Question 35?')).toBeTruthy();
    expect(screen.getByText('Conversation 2 Question 36?')).toBeTruthy();

    // Use shortcut 'p' to go back to Group 1
    fireEvent.keyDown(window, { key: 'p' });
    expect(await screen.findByText(/Questions 31–33 of 6/)).toBeTruthy();

    // Use shortcut 'n' to go forward to Group 2
    fireEvent.keyDown(window, { key: 'n' });
    expect(await screen.findByText(/Questions 34–36 of 6/)).toBeTruthy();
  });
});
