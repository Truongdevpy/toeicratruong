// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ExamAnswerOption } from './ExamAnswerOption';
import { FocusedPracticeRoom } from './FocusedPracticeRoom';
import { SettingsProvider } from '../context/SettingsContext';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 99999, role: 'vip', is_vip: true } }),
}));

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
});

afterEach(cleanup);

describe('Responsive Exam UI & Accessibility Regressions', () => {
  it('ExamAnswerOption provides radio semantics, preserves border-2 width, and shows non-color indicators', () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <ExamAnswerOption
        letter="A"
        label="(A) In the meeting room"
        isSelected={false}
        onSelect={onSelect}
      />
    );
    const radio = screen.getByRole('radio');
    expect(radio.getAttribute('aria-checked')).toBe('false');
    expect(radio.className).toContain('border-2');
    expect(radio.className).toContain('min-h-[48px]');

    fireEvent.click(radio);
    expect(onSelect).toHaveBeenCalledTimes(1);

    rerender(
      <ExamAnswerOption
        letter="A"
        label="(A) In the meeting room"
        isSelected={true}
        isSubmitted={true}
        isCorrect={true}
        onSelect={onSelect}
      />
    );
    expect(screen.getByLabelText('Đáp án đúng')).toBeTruthy();
  });

  it('FocusedPracticeRoom allows clicking Part 1 image to zoom (no pointer-events-none) and uses 2x2 mobile grid for Part 1', () => {
    const questions = [
      {
        id: 'p1-q1',
        question_number: 1,
        part: 1,
        question_text: '',
        options: { A: '(A)', B: '(B)', C: '(C)', D: '(D)' },
        correct_answer: 'B',
        audio_url: '/media/p1_q1.mp3',
        image_url: '/media/p1_q1.jpg',
      },
    ] as any[];

    const { container } = render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Part 1 Test"
          partNumber={1}
          levelKey="level-1"
          questions={questions}
          onExit={() => {}}
        />
      </SettingsProvider>
    );

    const imgs = Array.from(container.querySelectorAll('img'));
    expect(imgs.length).toBeGreaterThan(0);
    // Ensure wrapper does not block pointer events when annotator is inactive
    imgs.forEach((img) => {
      fireEvent.load(img);
      const outerWrapper = img.closest('.group');
      expect(outerWrapper?.className || '').not.toContain('pointer-events-none');
    });

    // Clicking first image opens lightbox dialog
    fireEvent.click(imgs[0]);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    // Part 1 options radiogroup uses compact 2-column grid on mobile (grid-cols-2 sm:grid-cols-1)
    const radiogroup = screen.getByRole('radiogroup');
    expect(radiogroup.className).toContain('grid-cols-2');
    expect(radiogroup.className).toContain('sm:grid-cols-1');
    expect(screen.getAllByRole('radio')).toHaveLength(4);
  });

  it('FocusedPracticeRoom collapses mobile Part 1 header to 1 row, removes cramped photo padding, and moves secondary toolbar below (A)(B)(C)(D) on mobile', () => {
    const questions = [
      {
        id: 'p1-compact-1',
        question_number: 1,
        part: 1,
        question_text: '',
        options: { A: '(A)', B: '(B)', C: '(C)', D: '(D)' },
        correct_answer: 'A',
        audio_url: '/media/p1_q1.mp3',
        image_url: '/media/p1_q1.jpg',
      },
    ] as any[];

    const { container } = render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Part 1 - Level 1"
          partNumber={1}
          levelKey="part1-compact-test"
          questions={questions}
          onExit={() => {}}
        />
      </SettingsProvider>
    );

    // 1. Header stays single-row (flex-nowrap)
    const header = container.querySelector('header');
    expect(header?.className).toContain('flex-nowrap');
    expect(header?.className).toContain('min-h-11');

    // 2. Mobile Part 1 image uses full-width responsive sizing without cramped my-3/p-2 box
    const imgs = Array.from(container.querySelectorAll('img'));
    const mobileImg = imgs.find((img) => img.className.includes('w-full'));
    expect(mobileImg).toBeTruthy();
    const mobileImgWrapper = mobileImg?.closest('.group');
    expect(mobileImgWrapper?.className || '').not.toContain('my-3');
    expect(mobileImgWrapper?.className || '').not.toContain(' p-2');

    // 3. Secondary actions (Hỏi bài, Hỏi AI) stay accessible and move below options on mobile (order-3 lg:order-2)
    const askCommunityBtn = screen.getByRole('button', { name: 'Hỏi bài' });
    const askAiBtn = screen.getByRole('button', { name: 'Hỏi AI' });
    expect(askCommunityBtn).toBeTruthy();
    expect(askAiBtn).toBeTruthy();
    const toolbarRow = askCommunityBtn.closest('div.order-3');
    expect(toolbarRow?.className).toContain('order-3');
    expect(toolbarRow?.className).toContain('lg:order-2');

    // 4. Question + options radiogroup sits directly above secondary toolbar on mobile (order-2 lg:order-3)
    const radiogroup = screen.getByRole('radiogroup');
    const questionsBlock = radiogroup.closest('div.order-2');
    expect(questionsBlock?.className).toContain('lg:order-3');
  });

  it('FocusedPracticeRoom uses sleek linear scrub bar (no wavy waveform) and moves speed + skip intro into collapsible audio settings', () => {
    const questions = [
      {
        id: 'p2-audio-1',
        question_number: 7,
        part: 2,
        question_text: '',
        options: { A: '(A)', B: '(B)', C: '(C)' },
        correct_answer: 'A',
        audio_url: '/media/p2_q7.mp3',
      },
    ] as any[];

    const { container } = render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Part 2 - Level 1"
          partNumber={2}
          levelKey="part2-custom-player-test"
          questions={questions}
          onExit={() => {}}
        />
      </SettingsProvider>
    );

    // Linear scrub progress bar exists (no wavy vertical waveform bars)
    const scrubBars = screen.getAllByRole('slider', { name: 'Thanh tiến trình âm thanh' });
    expect(scrubBars.length).toBeGreaterThanOrEqual(1);
    expect(container.querySelector('[title="Nhấn vào bất kỳ thanh sóng để tua"]')).toBeNull();

    // Audio settings panel (speed & skip intro) is hidden by default and toggles on click
    const panels = screen.getAllByTestId('audio-settings-panel');
    expect(panels[0].className).toContain('hidden');
    const toggles = screen.getAllByTestId('audio-settings-toggle');
    expect(toggles[0].getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggles[0]);
    expect(toggles[0].getAttribute('aria-expanded')).toBe('true');
    expect(panels[0].className).not.toContain('hidden');
    expect(panels[0].textContent).toContain('Bỏ qua mở đầu (Intro)');
    expect(panels[0].textContent).toContain('Tốc độ');
  });
});
