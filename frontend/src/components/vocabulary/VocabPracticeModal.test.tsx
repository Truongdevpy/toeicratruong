// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { VocabPracticeModal } from './VocabPracticeModal';
import { VocabLessonNode } from '../../types/vocabDuo';
import { VocabWord } from '../../types';

const mockNode: VocabLessonNode = {
  id: 'v_u1_n1',
  topicId: 'contracts',
  unitIndex: 0,
  nodeIndex: 0,
  type: 'practice_basic',
  title: 'Hợp đồng & Thương lượng',
  subtitle: '6 từ vựng cốt lõi',
  wordCount: 6,
  xpReward: 20
};

afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const mockWords: VocabWord[] = [
  {
    id: 'w1',
    word: 'agreement',
    meaning: 'hợp đồng, thỏa thuận',
    part_of_speech: 'noun',
    ipa: 'əˈɡriːmənt',
    example: 'The agreement was signed yesterday.',
    example_vi: 'Bản hợp đồng đã được ký hôm qua.',
    level: '600',
    category: 'Contracts'
  },
  {
    id: 'w2',
    word: 'negotiate',
    meaning: 'thương lượng, đàm phán',
    part_of_speech: 'verb',
    ipa: 'nɪˈɡoʊʃieɪt',
    example: 'We negotiated the contract terms.',
    example_vi: 'Chúng tôi đã đàm phán các điều khoản hợp đồng.',
    level: '650',
    category: 'Contracts'
  }
];

describe('VocabPracticeModal Theme and Rendering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders modal with light theme container classes by default', () => {
    render(
      <VocabPracticeModal
        node={mockNode}
        words={mockWords}
        hearts={5}
        isVip={false}
        onClose={vi.fn()}
        onComplete={vi.fn()}
      />
    );

    const modal = screen.getByTestId('vocab-practice-modal');
    expect(modal).not.toBeNull();
    // Modal container has light background as base (bg-slate-50) and dark mode variant (dark:bg-[#0f172a])
    expect(modal.className).toContain('bg-slate-50');
    expect(modal.className).toContain('dark:bg-[#0f172a]');

    // Inner card has white background for light mode
    const innerCard = modal.firstElementChild as HTMLElement;
    expect(innerCard.className).toContain('bg-white');
    expect(innerCard.className).toContain('dark:bg-[#131F24]');

    // Word heading container has light mode high-contrast text and dark variant
    const wordHeading = screen.getByText('agreement');
    expect(wordHeading).not.toBeNull();
    expect(wordHeading.parentElement?.className).toContain('text-slate-900');
    expect(wordHeading.parentElement?.className).toContain('dark:text-white');

    // Meaning is displayed with light mode text
    const meaningText = screen.getByText('hợp đồng, thỏa thuận');
    expect(meaningText).not.toBeNull();
    expect(meaningText.className).toContain('text-slate-900');
    expect(meaningText.className).toContain('dark:text-white');
  });

  it('allows advancing to next step and shows light-themed MCQ options', () => {
    render(
      <VocabPracticeModal
        node={mockNode}
        words={mockWords}
        hearts={5}
        isVip={false}
        onClose={vi.fn()}
        onComplete={vi.fn()}
      />
    );

    // Click "TIẾP TỤC" to move from flashcard to MCQ
    const nextButtons = screen.getAllByRole('button');
    const continueBtn = nextButtons.find((btn) => btn.textContent?.includes('TIẾP TỤC'));
    expect(continueBtn).toBeDefined();
    fireEvent.click(continueBtn!);

    // In MCQ mode, options are rendered with light backgrounds
    expect(screen.getByText(/Chọn nghĩa tiếng Việt chính xác/)).not.toBeNull();
    const correctOpt = screen.getByRole('button', { name: /hợp đồng, thỏa thuận/i });
    expect(correctOpt).not.toBeNull();
    expect(correctOpt.className).toContain('bg-white');
    expect(correctOpt.className).toContain('dark:bg-slate-800');

    // Select the option
    fireEvent.click(correctOpt);

    // Feedback shows correct status
    expect(screen.getByText('Chính xác! Xuất sắc lắm!')).not.toBeNull();
  });

  it('supports Enter key shortcuts to continue and check typed answers', () => {
    render(
      <VocabPracticeModal
        node={mockNode}
        words={mockWords}
        hearts={5}
        isVip={false}
        onClose={vi.fn()}
        onComplete={vi.fn()}
      />
    );

    // 1. In Flashcard mode, pressing Enter advances to MCQ mode
    expect(screen.getByText('agreement')).not.toBeNull();
    fireEvent.keyDown(window, { key: 'Enter' });

    // Now in MCQ mode
    expect(screen.getByText('Chọn nghĩa tiếng Việt chính xác (hoặc phím 1-4 / A-D):')).not.toBeNull();

    // 2. In MCQ mode, selecting option
    const correctOpt = screen.getByRole('button', { name: /hợp đồng, thỏa thuận/i });
    fireEvent.click(correctOpt);
    expect(screen.getByText('Chính xác! Xuất sắc lắm!')).not.toBeNull();

    // Pressing Enter when answer is checked advances to Fill mode
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.getByText('Thử thách gõ từ vựng')).not.toBeNull();

    // 3. In Fill mode, type wrong answer "contact" and press Enter
    const input = screen.getByPlaceholderText(/Gõ từ tiếng Anh/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'contact' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    // Shows incorrect feedback
    expect(screen.getByText('Chưa chính xác')).not.toBeNull();

    // 4. PRESSING ENTER AGAIN (The exact user issue in screenshot) continues to next step
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.getByText('Luyện đọc từ bằng Micro')).not.toBeNull();
  });
});

it('asks before closing, stays, saves and resumes the same checked exercise for the same account', () => {
  const onClose = vi.fn();
  const props = { node: mockNode, words: mockWords, hearts: 5, userId: 'alice', onClose, onComplete: vi.fn() };
  const first = render(<VocabPracticeModal {...props} />);
  fireEvent.click(screen.getByRole('button', { name: 'Đóng bài học' }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Ở lại học tiếp' }));
  fireEvent.click(screen.getByRole('button', { name: /TIẾP TỤC/ }));
  fireEvent.click(screen.getByRole('button', { name: /hợp đồng, thỏa thuận/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Đóng bài học' }));
  fireEvent.click(screen.getByRole('button', { name: 'Có, lưu tiến độ và thoát' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  first.unmount();
  const resumed = render(<VocabPracticeModal {...props} />);
  expect(screen.getByText(/Chọn nghĩa tiếng Việt chính xác/)).toBeTruthy();
  expect(screen.getByText('Chính xác! Xuất sắc lắm!')).toBeTruthy();
  resumed.unmount();
  render(<VocabPracticeModal {...props} userId="bob" />);
  expect(screen.queryByText(/Chọn nghĩa tiếng Việt chính xác/)).toBeNull();
});

it('discards saved position and reports storage failures without closing', () => {
  const onClose = vi.fn();
  render(<VocabPracticeModal node={mockNode} words={mockWords} hearts={5} userId="alice"
    onClose={onClose} onComplete={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Đóng bài học' }));
  const failingSave = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
  fireEvent.click(screen.getByRole('button', { name: 'Có, lưu tiến độ và thoát' }));
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
  failingSave.mockRestore();
  localStorage.setItem('toeic_vocab_checkpoint_v1:alice:v_u1_n1', '{}');
  fireEvent.click(screen.getByRole('button', { name: 'Không, thoát bỏ qua' }));
  expect(localStorage.getItem('toeic_vocab_checkpoint_v1:alice:v_u1_n1')).toBeNull();
  expect(onClose).toHaveBeenCalledTimes(1);
});
