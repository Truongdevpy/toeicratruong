// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FocusedPracticeRoom } from './FocusedPracticeRoom';
import { QuestionImage } from './QuestionImage';
import { SettingsProvider } from '../context/SettingsContext';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 99999, role: 'student' } }) }));

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function listeningQuestion(number: number, passageId: string) {
  return { id: `q${number}`, part: 3, question_number: number, passage_id: passageId,
    question_text: 'What will the speaker do?', audio_url: '/right.mp3', image_url: '/right.jpg',
    passage_text: 'The correct conversation.', transcript: 'The correct conversation.',
    options: ['Call.', 'Wait.', 'Travel.', 'Leave.'], correct_answer: 'A' } as never;
}

it('saves a passage in one request and reuses the attempt IDs after a retry', async () => {
  localStorage.setItem('toeic_token', 'test-token');
  const recorded: { question_id: string; client_attempt_id: string }[][] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    if (String(url) !== '/api/history/record-questions') throw new Error(`Unexpected request: ${String(url)}`);
    const payload = JSON.parse(String(options?.body));
    recorded.push(payload);
    if (recorded.length === 1) return Response.json({ detail: 'Thử lại' }, { status: 503 });
    return Response.json({ attempts: payload.map((_: unknown, index: number) => ({ id: index + 1, is_correct: true })) });
  });
  const passageId = 'transaction-test';
  const questions = [32, 33].map((number) => feedbackQuestion(3, number, passageId));
  const passages = [{ id: passageId, passage_id: passageId, part: 3, transcript: 'Listen to the shared conversation.' }];
  render(<SettingsProvider><FocusedPracticeRoom title="Part 3" partNumber={3}
    levelKey="transaction-level" questions={questions} passages={passages as never} onExit={() => {}} /></SettingsProvider>);

  for (const option of screen.getAllByText(/Wrong choice B/)) fireEvent.click(option);
  const submit = screen.getByRole('button', { name: /Nộp bài & Xem kết quả/ });
  fireEvent.click(submit);
  await screen.findByText('Không thể lưu bài làm. Vui lòng thử lại!');
  expect(screen.queryByTestId('part34-transcript')).toBeNull();
  fireEvent.click(submit);
  await screen.findByTestId('part34-transcript');
  await waitFor(() => expect(recorded).toHaveLength(2));
  expect(recorded[0].map((attempt) => attempt.question_id)).toEqual(['feedback-3-32', 'feedback-3-33']);
  expect(recorded[1].map((attempt) => attempt.client_attempt_id))
    .toEqual(recorded[0].map((attempt) => attempt.client_attempt_id));
});

function feedbackQuestion(part: number, number: number, passageId?: string) {
  return {
    id: `feedback-${part}-${number}`,
    part,
    question_number: number,
    passage_id: passageId || (part >= 3 ? `feedback-passage-${part}-${number}` : undefined),
    question_text: 'What is the correct response?',
    audio_url: '/feedback.mp3',
    image_url: part === 1 ? '/feedback.jpg' : undefined,
    passage_text: `Shared passage transcript for Part ${part}.`,
    transcript: `Per-question transcript for Part ${part}, question ${number}.`,
    explanation: `Per-question explanation for Part ${part}, question ${number}.`,
    options: { A: '(A) Correct choice.', B: '(B) Wrong choice B.', C: '(C) Wrong choice C.', D: '(D) Wrong choice D.' },
    option_a: '(A) Correct choice.',
    option_b: '(B) Wrong choice B.',
    option_c: '(C) Wrong choice C.',
    option_d: '(D) Wrong choice D.',
    correct_answer: 'A',
  } as never;
}

describe('practice media identity', () => {
  it('reveals a Part 5 option with the answer shortcut before allowing a selection', () => {
    render(<SettingsProvider><FocusedPracticeRoom title="Part 5" partNumber={5}
      levelKey="flip-part5" questions={[feedbackQuestion(5, 101)]} onExit={() => {}} /></SettingsProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Tùy chọn phòng luyện' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lật từ' }));
    expect(screen.queryByText('Correct choice.')).toBeNull();

    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' });
    expect(screen.getByText('Correct choice.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lật phương án B câu 101' })).toBeTruthy();

    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' });
    expect(screen.queryByRole('button', { name: 'Lật phương án B câu 101' })).toBeNull();
  });

  it.each([6, 7])('reveals options independently for each question in Part %i', (part) => {
    const questions = [131, 132].map((number) => ({
      ...feedbackQuestion(part, number) as object, passage_id: 'shared-reading-passage',
    }));
    render(<SettingsProvider><FocusedPracticeRoom title="Reading" partNumber={part}
      levelKey={`flip-part${part}`} questions={questions as never} onExit={() => {}} /></SettingsProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Tùy chọn phòng luyện' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lật từ' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Lật phương án A câu 131' }), { key: 'Enter' });
    expect(screen.queryByRole('button', { name: 'Lật phương án A câu 131' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Lật phương án A câu 132' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lật tất cả phương án câu 132' }));
    expect(screen.queryByRole('button', { name: 'Lật phương án B câu 132' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Lật phương án B câu 131' })).toBeTruthy();
  });

  it.each([1, 2, 3, 4])('keeps options in Listening Part %i out of flip mode', (part) => {
    localStorage.setItem('toeic_global_app_settings_v1', JSON.stringify({ latTu: true }));
    render(<SettingsProvider><FocusedPracticeRoom title="Listening" partNumber={part}
      levelKey={`flip-listening-${part}`} questions={[feedbackQuestion(part, 32)]} onExit={() => {}} /></SettingsProvider>);
    expect(screen.queryByRole('button', { name: 'Lật từ' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Lật phương án/ })).toBeNull();
  });

  it('seeks to the same intro endpoint on repeated clicks', () => {
    const { container } = render(<SettingsProvider><FocusedPracticeRoom title="Intro regression" partNumber={3}
      levelKey="intro-regression" questions={[listeningQuestion(32, 'one')]} onExit={() => {}} /></SettingsProvider>);
    const audio = container.querySelector('audio')!;
    audio.currentTime = 12;
    const skip = container.querySelector('button[title^="Bỏ qua đoạn đọc intro"]')!;
    fireEvent.click(skip);
    expect(audio.currentTime).toBe(5);
    fireEvent.click(skip);
    expect(audio.currentTime).toBe(5);
  });

  it('shows a visible explanation toggle in the desktop practice toolbar', () => {
    render(<SettingsProvider><FocusedPracticeRoom title="Explanation toggle" partNumber={6}
      levelKey="explanation-toggle" questions={[feedbackQuestion(6, 131)]} onExit={() => {}} /></SettingsProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Tùy chọn phòng luyện' }));
    const toggle = screen.getByRole('button', { name: 'Giải thích' });
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });

  it('pronounces the selected vocabulary phrase in English and pauses lesson audio', () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    vi.stubGlobal('speechSynthesis', { speak, cancel, getVoices: () => [] });
    vi.stubGlobal('SpeechSynthesisUtterance', class {
      text: string;
      constructor(text: string) { this.text = text; }
    });
    try {
      localStorage.setItem('toeic_global_app_settings_v1', JSON.stringify({ tuVung: true }));
      const question = { ...listeningQuestion(32, 'one') as object,
        vocabulary: [{ word: 'fishing pole', meaning: 'cần câu' }] };
      render(<SettingsProvider><FocusedPracticeRoom title="Pronunciation" partNumber={3}
        levelKey="pronunciation" questions={[question] as never} onExit={() => {}} /></SettingsProvider>);
      fireEvent.click(screen.getByRole('button', { name: 'Nghe phát âm fishing pole' }));
      expect(speak).toHaveBeenCalledTimes(1);
      expect(speak.mock.calls[0][0]).toMatchObject({ text: 'fishing pole', lang: 'en-US', rate: 0.9 });
      expect(cancel).toHaveBeenCalled();
      expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });
  it('uses the explicit passage ID before a conflicting order index', () => {
    localStorage.setItem('toeic_global_app_settings_v1', JSON.stringify({ danChung: true }));
    const questions = [32, 33, 34].map(number => listeningQuestion(number, 'right'));
    const passages = [
      { id: 'wrong', passage_id: 'wrong', part: 3, order_index: 32, audio_url: '/wrong.mp3', image_url: '/wrong.jpg', passage_text: 'An unrelated conversation.', transcript: 'An unrelated transcript.' },
      { id: 'right', passage_id: 'right', part: 3, order_index: 1, audio_url: '/right.mp3', image_url: '/right.jpg', passage_text: 'The correct conversation.', transcript: 'The correct conversation.' },
    ];
    const { container } = render(<SettingsProvider><FocusedPracticeRoom title="Identity regression" partNumber={3}
      levelKey="media-identity" questions={questions} passages={passages as never} onExit={() => {}} /></SettingsProvider>);
    expect(container.querySelector('audio')?.getAttribute('src')).toBe('/right.mp3');
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/right.jpg');
    expect(screen.queryByTestId('part34-transcript')).toBeNull();
    expect(screen.queryByText('An unrelated transcript.')).toBeNull();
  });

  it('keeps different explicit passage IDs separate even if a legacy audio URL is shared', () => {
    const questions = [listeningQuestion(32, 'first'), listeningQuestion(33, 'first'),
      listeningQuestion(35, 'second'), listeningQuestion(36, 'second'), listeningQuestion(37, 'second')];
    render(<SettingsProvider><FocusedPracticeRoom title="Group regression" partNumber={3}
      levelKey="group-identity" questions={questions} onExit={() => {}} /></SettingsProvider>);
    expect(screen.queryByText('Câu 35')).toBeNull();
  });

  it('loads a new question image after the previous image failed', () => {
    const view = render(<QuestionImage src="/missing.jpg" part={1} questionNumber={1} />);
    fireEvent.error(view.container.querySelector('img')!);
    expect(screen.getByText(/Không thể tải hình ảnh/)).toBeTruthy();
    view.rerender(<QuestionImage src="/valid.jpg" part={1} questionNumber={2} />);
    expect(view.container.querySelector('img')?.getAttribute('src')).toBe('/valid.jpg');
    expect(screen.queryByText(/Không thể tải hình ảnh/)).toBeNull();
  });

  it('plays local_audio for single questions when audio_url is absent', () => {
    const question = { id: 'q7', part: 2, question_number: 7, local_audio: '/local-q7.mp3',
      question_text: 'Listen', options: ['Now.', 'Here.', 'Ann.'], correct_answer: 'A' } as never;
    const { container } = render(<SettingsProvider><FocusedPracticeRoom title="Local audio regression" partNumber={2}
      levelKey="local-audio" questions={[question]} onExit={() => {}} /></SettingsProvider>);
    expect(container.querySelector('audio')?.getAttribute('src')).toBe('/local-q7.mp3');
  });

  it.each([1, 2])('hides answer transcript and explanation for listening Part %i', (part) => {
    const question = feedbackQuestion(part, part);
    render(<SettingsProvider><FocusedPracticeRoom title={`Part ${part} feedback`} partNumber={part}
      levelKey={`feedback-part-${part}`} questions={[question]} onExit={() => {}} /></SettingsProvider>);

    fireEvent.click(screen.getAllByText(/\(A\)/)[0]);

    expect(screen.queryByText(/Lời thoại câu/)).toBeNull();
    expect(screen.queryByText('Giải thích:')).toBeNull();
    expect(screen.queryByText(/Giải thích chi tiết bằng AI/)).toBeNull();
    expect(screen.queryByText(`Per-question transcript for Part ${part}, question ${part}.`)).toBeNull();
    expect(screen.queryByText(`Per-question explanation for Part ${part}, question ${part}.`)).toBeNull();
  });

  it.each([3, 4])('shows one transcript in the left pane after submission and keeps question explanations for Part %i', (part) => {
    const questionNumbers = part === 3 ? [32, 33, 34] : [71, 72, 73];
    const passageId = `feedback-passage-${part}`;
    const questions = questionNumbers.map(number => ({ ...(feedbackQuestion(part, number) as any), passage_id: passageId } as never));
    const passageText = `Shared passage transcript for Part ${part}.`;
    const passages = [{ id: passageId, passage_id: passageId, part, passage_text: passageText, transcript: passageText }];
    const { container } = render(<SettingsProvider><FocusedPracticeRoom title={`Part ${part} feedback`} partNumber={part}
      levelKey={`feedback-part-${part}`} questions={questions} passages={passages as never} onExit={() => {}} /></SettingsProvider>);

    expect(screen.queryByTestId('part34-transcript')).toBeNull();
    fireEvent.click(screen.getAllByText(/Wrong choice B/)[0]);
    fireEvent.click(screen.getByRole('button', { name: /Nộp bài & Xem kết quả/ }));

    const transcript = screen.getByTestId('part34-transcript');
    const panes = container.querySelectorAll('main > section');
    expect(transcript.textContent).toContain('Audio Transcript:');
    expect(transcript.textContent).toContain(passageText);
    expect(container.querySelectorAll('[data-testid="part34-transcript"]')).toHaveLength(1);
    expect(panes[0]?.contains(transcript)).toBe(true);
    expect(panes[1]?.contains(transcript)).toBe(false);
    expect(screen.queryByText(/Lời thoại câu/)).toBeNull();
    expect(screen.queryByText(`Per-question transcript for Part ${part}, question ${questionNumbers[0]}.`)).toBeNull();
    expect(screen.getAllByText('Giải thích:').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Giải thích chi tiết bằng AI/).length).toBeGreaterThan(0);
    expect(screen.getByText(`Per-question explanation for Part ${part}, question ${questionNumbers[2]}.`)).toBeTruthy();
  });

  it('keeps global evidence highlighting in the passage instead of repeating it under the question', () => {
    localStorage.setItem('toeic_global_app_settings_v1', JSON.stringify({ danChung: true }));
    const passageId = 'evidence-only-passage';
    const evidenceText = 'The speaker confirmed the revised schedule on Monday.';
    const question = {
      ...(feedbackQuestion(4, 71) as any),
      passage_id: passageId,
      evidence: evidenceText,
    } as never;
    const passages = [{
      id: passageId,
      passage_id: passageId,
      part: 4,
      passage_text: evidenceText,
      transcript: evidenceText,
    }];

    const { container } = render(<SettingsProvider><FocusedPracticeRoom title="Evidence location regression" partNumber={4}
      levelKey="evidence-location" questions={[question]} passages={passages as never} onExit={() => {}} /></SettingsProvider>);

    fireEvent.click(screen.getAllByText(/Wrong choice B/)[0]);
    fireEvent.click(screen.getByRole('button', { name: /Nộp bài & Xem kết quả/ }));

    const transcript = screen.getByTestId('part34-transcript');
    expect(transcript.textContent).toContain(evidenceText);
    expect(transcript.querySelector('mark[data-evidence-q="71"]')).not.toBeNull();
    expect(screen.queryByText(/Dẫn chứng đáp án \(Câu 71\)/)).toBeNull();
    expect(container.querySelector('[data-testid="part34-transcript"] mark')).not.toBeNull();
  });

  it.each([3, 4, 6, 7])('renders proper passage question range labels in question drawer for Part %i', (part) => {
    const startNum = part === 3 ? 32 : part === 4 ? 71 : part === 6 ? 131 : 147;
    const qCount = part === 6 ? 4 : part === 7 ? 2 : 3;
    const endNum = startNum + qCount - 1;
    const passageId = `drawer-passage-${part}-1`;
    const questions = Array.from({ length: qCount }, (_, i) => ({
      ...(feedbackQuestion(part, startNum + i) as any),
      passage_id: passageId,
      question_number: startNum + i,
    } as never));
    const passages = [{ id: passageId, passage_id: passageId, part, passage_text: 'Text', transcript: 'Text' }];

    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title={`Part ${part} Drawer Test`}
          partNumber={part}
          levelKey={`drawer-part-${part}`}
          questions={questions}
          passages={passages as never}
          onExit={() => {}}
        />
      </SettingsProvider>
    );

    // Open question drawer
    fireEvent.click(screen.getByTitle(/Danh sách câu hỏi/));

    // Drawer header is shown
    expect(screen.getByText('Danh sách câu hỏi')).toBeTruthy();

    // Must show exact question range, NOT '$yfirstNu...'
    expect(screen.queryByText(/\$yfirstNu/)).toBeNull();
    const expectedLabel = `${startNum}-${endNum}`;
    expect(screen.getByText(expectedLabel)).toBeTruthy();
  });

  it('navigates to previous question via keyboard shortcuts (ArrowLeft, P, Backspace) and Câu trước button', () => {
    const q1 = {
      id: 'q1',
      part: 5,
      question_number: 101,
      question_text: 'Ms. Sato will review the proposal before the client arrives.',
      options: ['review', 'reviews', 'reviewed', 'reviewing'],
      correct_answer: 'A',
    } as never;
    const q2 = {
      id: 'q2',
      part: 5,
      question_number: 102,
      question_text: 'The spare keys are kept behind the reception desk.',
      options: ['behind', 'between', 'during', 'among'],
      correct_answer: 'A',
    } as never;

    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Part 5 Shortcut Test"
          partNumber={5}
          levelKey="shortcut-test"
          questions={[q1, q2]}
          initialIndex={1}
          onExit={() => {}}
        />
      </SettingsProvider>
    );

    // Initial question is Question 2 (q2)
    expect(screen.getAllByText(/The spare keys are kept behind the reception desk/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Câu trước/).length).toBeGreaterThan(0);

    // Press ArrowLeft to go back to Question 1 (q1)
    fireEvent.keyDown(window, { key: 'ArrowLeft', code: 'ArrowLeft' });
    expect(screen.getAllByText(/Ms. Sato will review the proposal/).length).toBeGreaterThan(0);

    // Advance to Question 2 via ArrowRight
    fireEvent.keyDown(window, { key: 'ArrowRight', code: 'ArrowRight' });
    expect(screen.getAllByText(/The spare keys are kept behind the reception desk/).length).toBeGreaterThan(0);

    // Press 'p' to go back to Question 1
    fireEvent.keyDown(window, { key: 'p', code: 'KeyP' });
    expect(screen.getAllByText(/Ms. Sato will review the proposal/).length).toBeGreaterThan(0);

    // Advance to Question 2 via 'n'
    fireEvent.keyDown(window, { key: 'n', code: 'KeyN' });
    expect(screen.getAllByText(/The spare keys are kept behind the reception desk/).length).toBeGreaterThan(0);

    // Press Backspace to go back to Question 1
    fireEvent.keyDown(window, { key: 'Backspace', code: 'Backspace' });
    expect(screen.getAllByText(/Ms. Sato will review the proposal/).length).toBeGreaterThan(0);

    // Advance to Question 2 via Enter
    fireEvent.keyDown(window, { key: 'Enter', code: 'Enter' });
    expect(screen.getAllByText(/The spare keys are kept behind the reception desk/).length).toBeGreaterThan(0);

    // Click "Câu trước" button to go back to Question 1
    const prevButtons = screen.getAllByTitle(/Câu trước/);
    fireEvent.click(prevButtons[0]);
    expect(screen.getAllByText(/Ms. Sato will review the proposal/).length).toBeGreaterThan(0);
  });

  it('supports mobile reading tab toggling between passage and questions for Part 7', () => {
    const questions = [
      { id: 'q147', part: 7, question_number: 147, question_text: 'What is the memo about?', options: ['A', 'B', 'C', 'D'], correct_answer: 'A', passage_id: 'p1' },
      { id: 'q148', part: 7, question_number: 148, question_text: 'When is the deadline?', options: ['A', 'B', 'C', 'D'], correct_answer: 'B', passage_id: 'p1' },
    ];
    const passages = [
      { id: 'p1', passage_id: 'p1', part: 7, passage_text: 'This is a detailed reading passage for Part 7.', transcript: '' }
    ];

    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Part 7 Mobile Toggle Test"
          partNumber={7}
          levelKey="p7-mobile-test"
          questions={questions as never}
          passages={passages as never}
          onExit={() => {}}
        />
      </SettingsProvider>
    );

    // Initial mobile tab buttons exist
    const passageTabBtn = screen.getByRole('button', { name: /Đoạn văn đọc hiểu/i });
    const questionsTabBtn = screen.getByRole('button', { name: /Câu hỏi \(147–148\)/i });
    expect(passageTabBtn).toBeTruthy();
    expect(questionsTabBtn).toBeTruthy();

    // Clicking questions tab activates questions
    fireEvent.click(questionsTabBtn);
    expect(screen.getByText(/Quay lại đọc bài/)).toBeTruthy();

    // Clicking back button activates passage
    fireEvent.click(screen.getByText(/Quay lại đọc bài/));
    expect(screen.getByText(/Trả lời câu hỏi \(2 câu\)/)).toBeTruthy();
  });

  it('renders Part 2 in consistent 2-column full-width layout matching other listening parts', () => {
    const q1 = {
      id: 'q1',
      part: 2,
      question_number: 1,
      question_text: 'Where is the meeting room?',
      options: ['On the second floor.', 'At 2 PM.', 'Yes, I do.'],
      correct_answer: 'A',
    } as never;

    const { container } = render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Part 2 Fullscreen Layout Test"
          partNumber={2}
          levelKey="part2_Level 1"
          questions={[q1]}
          onExit={() => {}}
        />
      </SettingsProvider>
    );

    const sections = container.querySelectorAll('main > section');
    // Must render 2 split-screen sections (Left Column & Right Column)
    expect(sections).toHaveLength(2);
    // Left column contains Part 2 Listening header & directions
    expect(sections[0].textContent).toContain('Part 2 · Question - Response');
    expect(sections[0].className).toContain('lg:w-1/2');
    expect(sections[0].className).toContain('lg:h-full');
    // Right column contains question choices & is also half-width on desktop
    expect(sections[1].className).toContain('lg:w-1/2');
    expect(sections[1].className).toContain('lg:h-full');
  });

  it('removes redundant spoiler elements in Part 2 before answering and reveals them post-answer', () => {
    localStorage.setItem('toeic_global_app_settings_v1', JSON.stringify({ tuVung: true, songNgu: true }));
    const q1 = {
      id: 'q7',
      part: 2,
      question_number: 7,
      question_text: 'Where is the meeting room?',
      vietnamese_translation: 'Phòng họp ở đâu?',
      options: ['On the second floor.', 'At 2 PM.', 'Yes, I do.'],
      option_a: 'On the second floor.',
      option_b: 'At 2 PM.',
      option_c: 'Yes, I do.',
      correct_answer: 'A',
      vocabulary: [{ word: 'meeting', meaning: 'cuộc họp' }],
    } as never;

    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Part 2 Redundancy Test"
          partNumber={2}
          levelKey="part2_Level 1"
          questions={[q1]}
          onExit={() => {}}
        />
      </SettingsProvider>
    );

    // 1. Toolbar: Lật Từ button is removed in Part 2
    expect(screen.queryByTitle(/Chế độ Lật từ/)).toBeNull();

    // 2. Before answer: Question Type badge is hidden to prevent spoilers
    expect(screen.queryByText(/🏷️ Dạng bài:/)).toBeNull();

    // 3. Before answer: Vietnamese translation & "Bật dịch" are hidden
    expect(screen.queryByText('Phòng họp ở đâu?')).toBeNull();
    expect(screen.queryByText(/Dịch nghĩa câu/)).toBeNull();
    expect(screen.queryByText(/Bật dịch/)).toBeNull();

    // 4. Before answer: Key vocabulary is hidden to avoid revealing question words
    expect(screen.queryByText(/Từ vựng quan trọng/)).toBeNull();
    expect(screen.queryByText('cuộc họp')).toBeNull();

    // 5. Before answer: Options show 'Phương án (A)', 'Phương án (B)', 'Phương án (C)'
    expect(screen.getByText('Phương án (A)')).toBeTruthy();
    expect(screen.getByText('Phương án (B)')).toBeTruthy();
    expect(screen.getByText('Phương án (C)')).toBeTruthy();

    // 6. Answer the question
    fireEvent.click(screen.getByText('Phương án (A)'));

    // Post-answer: Question text & translation revealed
    expect(screen.getByText('Where is the meeting room?')).toBeTruthy();
    expect(screen.getAllByText('Phòng họp ở đâu?').length).toBeGreaterThan(0);

    // Post-answer: Option texts revealed
    expect(screen.getByText('On the second floor.')).toBeTruthy();

    // Post-answer: Question type revealed
    expect(screen.getByText(/🏷️ Dạng bài:/)).toBeTruthy();

    // Post-answer: Vocabulary revealed
    expect(screen.getByText(/Từ vựng quan trọng/)).toBeTruthy();
    expect(screen.getByText('meeting')).toBeTruthy();
  });

  it('renders Part 5 in consistent 2-column full-width layout with sentence analysis and choices', () => {
    localStorage.setItem(
      'toeic_global_app_settings_v1',
      JSON.stringify({ songNgu: true, meoLamBai: true, tuVung: true })
    );

    const q5 = {
      id: 'q68',
      part: 5,
      question_number: 68,
      question_text: 'Halden Mobility has sold its scooter division in order to _______ on the manufacture of electric vans.',
      vietnamese_translation: 'Halden Mobility đã bán bộ phận xe tay ga để tập trung vào việc sản xuất xe tải điện.',
      options: ['maintain', 'embrace', 'oversee', 'focus'],
      option_a: 'maintain',
      option_b: 'embrace',
      option_c: 'oversee',
      option_d: 'focus',
      correct_answer: 'D',
      vocabulary: [
        { word: 'scooter', meaning: 'xe tay ga' },
        { word: 'manufacture', meaning: 'sản xuất' },
      ],
      grammar_tip: 'Sau in order to là động từ nguyên mẫu (V-inf). Đi với giới từ on là động từ focus on.',
      explanation: 'Chọn D (focus) vì cấu trúc "focus on" có nghĩa là tập trung vào điều gì.',
    } as never;

    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Part 5 Full Screen Test"
          partNumber={5}
          levelKey="part5_Level 1"
          questions={[q5]}
          onExit={() => {}}
        />
      </SettingsProvider>
    );

    // 1. Header displays Part 5 · Incomplete Sentences
    expect(screen.getAllByText(/Part 5 · Incomplete Sentences/).length).toBeGreaterThan(0);

    // 2. "Phân tích câu hỏi & ngữ cảnh" is removed to prevent redundant question duplication
    expect(screen.queryByText(/Phân tích câu hỏi & ngữ cảnh/)).toBeNull();

    // 3. Left Column has Mẹo làm bài Part 5
    expect(screen.getAllByText(/Mẹo làm bài Part 5/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Sau in order to là động từ nguyên mẫu/)).toBeTruthy();

    // 4. Left Column has Key Vocabulary
    expect(screen.getAllByText(/Từ vựng quan trọng/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('scooter').length).toBeGreaterThan(0);
    expect(screen.getAllByText('manufacture').length).toBeGreaterThan(0);

    // 5. Right Column has choices A, B, C, D
    expect(screen.getByText('maintain')).toBeTruthy();
    expect(screen.getByText('embrace')).toBeTruthy();
    expect(screen.getByText('oversee')).toBeTruthy();
    expect(screen.getByText('focus')).toBeTruthy();

    // 6. Selecting answer D marks as correct and reveals explanation
    fireEvent.click(screen.getByText('focus'));
    expect(screen.getByText(/Chính xác ✓/)).toBeTruthy();
    expect(screen.getByText(/Chọn D \(focus\) vì cấu trúc "focus on"/)).toBeTruthy();
  });

  it('correctly numbers Part 5 questions and passage clusters in mock test practice runner', () => {
    // Simulate a full mock test with Part 1-7 (200 questions)
    const questions = Array.from({ length: 200 }, (_, i) => {
      const qNum = i + 1;
      let part = 1;
      if (qNum <= 6) part = 1;
      else if (qNum <= 31) part = 2;
      else if (qNum <= 70) part = 3;
      else if (qNum <= 100) part = 4;
      else if (qNum <= 130) part = 5;
      else if (qNum <= 146) part = 6;
      else part = 7;

      return {
        id: `q_${qNum}`,
        part,
        question_number: qNum,
        question_text: qNum === 125
          ? 'Candidates hoping to join Ashworth Consulting should be ready to take an assessment.'
          : (qNum === 100 ? 'What will the listener receive this afternoon?' : `Question text for ${qNum}`),
        options: ['A', 'B', 'C', 'D'],
        correct_answer: 'A',
        passage_id: (part === 3 || part === 4 || part === 6 || part === 7) ? `pass_${Math.floor((qNum - 1) / 3)}` : undefined,
      };
    }) as never[];

    // Render runner at Question 125 (0-based index 124 in questions)
    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Crack TOEIC 2 - Test 3 · Luyện tập"
          levelBadge="Luyện tập"
          partNumber={5}
          questions={questions}
          initialIndex={124}
          onExit={() => {}}
        />
      </SettingsProvider>
    );

    // 1. Top header pill and bottom drawer pill must show "Câu 125/200", NOT "Câu 79/200" or "Đoạn 54/103"
    expect(screen.queryByText(/79\/200/)).toBeNull();
    expect(screen.queryByText(/54\/103/)).toBeNull();
    expect(screen.getAllByText(/Câu 125\/200/).length).toBeGreaterThan(0);

    // 2. Question Title must display "125.", NOT "79."
    expect(screen.getAllByText('125.').length).toBeGreaterThan(0);
    expect(screen.queryByText('79.')).toBeNull();
  });

  it('renders multi-passage Part 7 questions with separated document cards and switcher tabs', () => {
    const multiPassageText = `Harbor Lights Design Expo\n\nExhibit Schedule\n\nThursday, March 14\n- 2:00 P.M. Opening presentation by Lena Ortiz\n- 7:00 P.M. Interactive display session by Northbay Studio\n\nAll exhibits are located in the Seaview Convention Center.\n\nFrom Harbor Lights Design Expo, March 14, 10:05 A.M.\n\nDue to repairs in the main exhibition area, this afternoon's presentation will be moved to Room C of the Seaview Convention Center.`;

    const questions = [
      {
        id: 'q176',
        part: 7,
        question_number: 176,
        question_text: 'Who was originally scheduled to use the Meridian Gallery?',
        options: { A: 'Marcus Bell', B: 'Northbay Studio', C: 'Lena Ortiz', D: 'Argo Home Systems' },
        correct_answer: 'B',
        passage_id: 'pass_38',
        passage_text: multiPassageText,
      },
      {
        id: 'q177',
        part: 7,
        question_number: 177,
        question_text: 'Where will the presentation take place?',
        options: { A: 'Room A', B: 'Room B', C: 'Room C', D: 'Room D' },
        correct_answer: 'C',
        passage_id: 'pass_38',
        passage_text: multiPassageText,
      }
    ] as never[];

    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Part 7 · Đoạn kép & Ba (Multi-passages)"
          levelBadge="Level 1"
          partNumber={7}
          questions={questions}
          initialIndex={0}
          onExit={() => {}}
        />
      </SettingsProvider>
    );

    // Verify header indicates multi-passage (Đoạn văn kép)
    expect(screen.getByText(/Đoạn văn kép/i)).toBeDefined();

    // Verify switcher tabs exist
    expect(screen.getByText(/Tất cả \(2 văn bản\)/i)).toBeDefined();
    expect(screen.getAllByText(/Văn bản 1/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Văn bản 2/i).length).toBeGreaterThanOrEqual(1);

    // Verify both document cards are rendered distinctly
    expect(screen.getByTestId('multi-passage-doc-1')).toBeDefined();
    expect(screen.getByTestId('multi-passage-doc-2')).toBeDefined();
    expect(screen.getByTestId('multi-passage-doc-1').textContent).toContain('Exhibit Schedule');
    expect(screen.getByTestId('multi-passage-doc-2').textContent).toContain('From Harbor Lights Design Expo');
  });
});
