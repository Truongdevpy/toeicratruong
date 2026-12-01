// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { ReadingPracticePage } from './ReadingPracticePage';
import { SettingsProvider } from '../context/SettingsContext';
import { practiceProgressStore } from '../services/practiceProgressStore';

const authState = vi.hoisted(() => ({
  user: { id: 1, role: 'vip', name: 'Test User' } as any,
  profile: null,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => authState,
}));

const mockGetPracticeByPart = vi.fn();

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getPracticeByPart: (...args: any[]) => mockGetPracticeByPart(...args),
      submitPracticeResult: vi.fn().mockResolvedValue({ status: 'ok' }),
      evaluateAIPerformance: vi.fn().mockResolvedValue({}),
    },
  };
});

describe('ReadingPracticePage Part Synchronization & Stale Data Prevention', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockGetPracticeByPart.mockImplementation(async (part: number, params: any) => {
      if (params?.limit === 1) {
        return {
          part,
          total: 100,
          by_level: { 'Level 1': 50, 'Level 2': 50 },
          questions: [],
        };
      }
      if (part === 5) {
        return {
          part: 5,
          total: 2,
          questions: [
            {
              id: 'p5_q1',
              part: 5,
              question_number: 101,
              question_text: 'Halden Mobility has sold its scooter division in order to maintain.',
              options: { A: 'maintain', B: 'embrace', C: 'oversee', D: 'focus' },
              correct_answer: 'D',
            },
            {
              id: 'p5_q2',
              part: 5,
              question_number: 102,
              question_text: 'Customer satisfaction is our highest priority.',
              options: { A: 'satisfy', B: 'satisfaction', C: 'satisfying', D: 'satisfied' },
              correct_answer: 'B',
            },
          ],
          passages: [],
        };
      }
      if (part === 7) {
        return {
          part: 7,
          total: 1,
          questions: [
            {
              id: 'p7_q1',
              part: 7,
              question_number: 1,
              question_text: 'Who was originally scheduled to use the Meridian Gallery?',
              options: { A: 'Marcus Bell', B: 'Northbay Studio', C: 'Lena Ortiz', D: 'Argo Home Systems' },
              correct_answer: 'A',
              passage_id: 'pass_1',
            },
          ],
          passages: [
            {
              id: 'pass_1',
              passage_id: 'pass_1',
              part: 7,
              passage_text: 'From Harbor Lights Design Expo, March 14...',
              questions: [],
            },
          ],
        };
      }
      return { part, total: 0, questions: [], passages: [] };
    });
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    window.history.replaceState({}, '', '/practice/reading');
  });

  it('loads Part 5 questions when deeplink URL specifies part=5&level=Level+2', async () => {
    window.history.replaceState({}, '', '/practice/reading?part=5&level=Level+2&q=1');

    render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    await waitFor(() => {
      // Must have requested Part 5, NOT Part 7
      expect(mockGetPracticeByPart).toHaveBeenCalledWith(5, expect.objectContaining({ level: 'Level 2' }));
    });

    await waitFor(() => {
      // Verify Part 5 question is rendered on screen
      expect(screen.getByText(/Halden Mobility/i)).toBeTruthy();
      // Verify Part 7 text is NOT on screen
      expect(screen.queryByText(/Meridian Gallery/i)).toBeNull();
    });
  });

  it('uses the stable question ID in a bookmark link when the question order changes', async () => {
    window.history.replaceState({}, '', '/practice/reading?part=5&level=Level+2&q=1&qid=p5_q2');

    render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    expect(await screen.findByText(/Customer satisfaction is our highest priority/i)).toBeTruthy();
    expect(screen.queryByText(/Halden Mobility has sold its scooter division/i)).toBeNull();
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('qid')).toBe('p5_q2'));
  });

  it('skips a stale deeplink to a question already answered from another filter in the same Part', async () => {
    practiceProgressStore.recordAnswer('part5_topic_Từ vựng', 'p5_q1', 'A', false);
    window.history.replaceState({}, '', '/practice/reading?part=5&level=Level+2&q=1&qid=p5_q1');

    render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    expect(await screen.findByText(/Customer satisfaction is our highest priority/i)).toBeTruthy();
    expect(screen.queryByText(/Halden Mobility has sold its scooter division/i)).toBeNull();
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('qid')).toBe('p5_q2'));

    practiceProgressStore.resetLevel('part5_topic_Từ vựng');
  });

  it('updates URL with part=5 and clears old params when user switches to Part 5 tab', async () => {
    window.history.replaceState({}, '', '/practice/reading?part=7');

    render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    // Wait for catalog to render
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Part 5$/i })).toBeTruthy();
    });

    // Click Part 5 tab button
    const part5Tab = screen.getByRole('button', { name: /^Part 5$/i });
    fireEvent.click(part5Tab);

    // URL should now have part=5
    const params = new URLSearchParams(window.location.search);
    expect(params.get('part')).toBe('5');
    expect(params.get('level')).toBeNull();
  });

  it('shows level totals from practice metadata instead of fallback counts', async () => {
    window.history.replaceState({}, '', '/practice/reading?part=5');

    render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    expect((await screen.findAllByText('0/50')).length).toBeGreaterThan(0);
    expect(screen.queryByText('0/1704')).toBeNull();
  });

  it('reverts to catalog and clears questions if loading fails, preventing stale Part 7 questions in Part 5', async () => {
    // First, simulate failure on part 5
    mockGetPracticeByPart.mockImplementation(async (part: number, params: any) => {
      if (params?.limit === 1) {
        return { part, total: 100, by_level: { 'Level 2': 100 }, questions: [] };
      }
      throw new Error('500 Internal Server Error');
    });

    window.history.replaceState({}, '', '/practice/reading?part=5');
    render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    // Wait for catalog level cards
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Học ngay/i }).length).toBeGreaterThan(0);
    });

    // Click "Học ngay" on Level 2
    const startBtns = screen.getAllByRole('button', { name: /Học ngay/i });
    fireEvent.click(startBtns[0]);

    await waitFor(() => {
      // Should show error toast and remain in catalog, NOT stuck in runner
      expect(screen.getByText(/Không thể tải câu hỏi luyện đọc/i)).toBeTruthy();
    });

    // Stale runner room should NOT be displayed
    expect(screen.queryByText(/Meridian Gallery/i)).toBeNull();
    expect(screen.queryByText(/Who was originally scheduled/i)).toBeNull();
  });

  it('hides the redundant Grammar tab on Reading Practice and renders only Part 5, Part 6, Part 7', async () => {
    window.history.replaceState({}, '', '/practice/reading');

    render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Part 5$/i })).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Part 6$/i })).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Part 7$/i })).toBeTruthy();
    });

    expect(screen.queryByRole('button', { name: /^Ngữ pháp$/i })).toBeNull();
    expect(screen.queryByText(/Hòa hợp chủ ngữ/i)).toBeNull();
  });

  it('redirects legacy ?part=grammar deeplink to /practice/grammar', async () => {
    const onNavigate = vi.fn();
    window.history.replaceState({}, '', '/practice/reading?part=grammar');

    render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={onNavigate} />
      </SettingsProvider>
    );

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith('/practice/grammar');
    });
  });

  it('keeps complete Part 6 passages for non-VIP users on Level 3+ instead of slicing to 1 orphan question', async () => {
    const prevUser = authState.user;
    authState.user = { id: 2, role: 'student', is_vip: false, name: 'Free User' };

    const makeP6 = (pid: string, startNum: number) =>
      Array.from({ length: 4 }, (_, idx) => ({
        id: `${pid}_q${startNum + idx}`,
        part: 6,
        question_number: startNum + idx,
        source_question_number: startNum + idx,
        passage_id: pid,
        passage_text: `<p>Sample passage ${pid} ------- (${startNum}) ------- (${startNum + 1}) ------- (${startNum + 2}) ------- (${startNum + 3})</p>`,
        question_text: '',
        options: { A: 'optA', B: 'optB', C: 'optC', D: 'optD' },
        correct_answer: 'A',
      }));

    const p6Questions = [...makeP6('p6_1', 131), ...makeP6('p6_2', 135)];
    mockGetPracticeByPart.mockImplementation(async (part: number, params: any) => {
      if (params?.limit === 1) {
        return { part, total: 100, by_level: { 'Level 3': 100 }, questions: [] };
      }
      return {
        part: 6,
        total: p6Questions.length,
        questions: p6Questions,
        passages: [
          { id: 'p6_1', passage_id: 'p6_1', part: 6, passage_text: p6Questions[0].passage_text, questions: p6Questions.slice(0, 4) },
          { id: 'p6_2', passage_id: 'p6_2', part: 6, passage_text: p6Questions[4].passage_text, questions: p6Questions.slice(4, 8) },
        ],
      };
    });

    try {
      window.history.replaceState({}, '', '/practice/reading?part=6&level=Level+3&q=5');
      render(
        <SettingsProvider>
          <ReadingPracticePage onNavigate={vi.fn()} />
        </SettingsProvider>
      );

      expect(await screen.findByText(/4 câu hỏi liên quan/i)).toBeTruthy();
      expect(screen.getByText('135.')).toBeTruthy();
      expect(screen.getByText('138.')).toBeTruthy();
    } finally {
      authState.user = prevUser;
    }
  });
});
