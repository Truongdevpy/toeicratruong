// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { buildDictationTarget, FocusedPracticeRoom, getPassageGroupType, getQuestionVocabList, getRefinedQuestionType, splitDictationSegments } from './FocusedPracticeRoom';
import { SettingsProvider } from '../context/SettingsContext';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 99999, role: 'student' } }) }));

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('FocusedPracticeRoom - Group Type & Question Type Classification', () => {
  it('uses every spoken Part 1 option as the dictation target and splits them into replay segments', () => {
    const target = buildDictationTarget({
      options: {
        A: "She's sharpening an axe.",
        B: "She's opening a shed door.",
        C: "She's sitting on a tree stump.",
        D: "She's stacking some firewood.",
      },
      correct_answer: 'D',
    }, 1);

    expect(target).toContain("She's sharpening an axe.");
    expect(target).toContain("She's stacking some firewood.");
    expect(splitDictationSegments(target)).toHaveLength(4);
  });

  it('includes the prompt and all three spoken responses in the Part 2 dictation target', () => {
    const target = buildDictationTarget({
      question_text: 'Where is the meeting?',
      options: { A: 'In the conference room.', B: 'At three o’clock.', C: 'I sent the report.' },
    }, 2);

    expect(target.split('\n')).toHaveLength(4);
    expect(target).toContain('Where is the meeting?');
    expect(target).toContain('I sent the report.');
  });

  it('splits a single-line dictation transcript into sentence segments', () => {
    expect(splitDictationSegments('Good morning. Please take your seats. The talk begins at noon.'))
      .toEqual(['Good morning.', 'Please take your seats.', 'The talk begins at noon.']);
  });

  it('extracts vocabulary from the current question when metadata is absent', () => {
    const words = getQuestionVocabList({
      question_text: 'The supplier will deliver equipment tomorrow.',
      options: { A: 'equipment', B: 'building', C: 'employee', D: 'customer' },
    });
    expect(words.length).toBeGreaterThan(0);
    expect(words.map((item) => item.word)).toContain('equipment');
  });

  it('reads imported vocabulary entries that use surface, text, and vi fields', () => {
    const words = getQuestionVocabList({
      vocabulary: [
        { text: 'community center', surface: 'Community Center', vi: 'trung tâm cộng đồng' },
        { text: 'accept', surface: 'accepting', vi: 'chấp nhận' },
      ],
    });
    expect(words).toEqual([
      { word: 'Community Center', meaning: 'trung tâm cộng đồng' },
      { word: 'accepting', meaning: 'chấp nhận' },
    ]);
  });

  it('falls back to question text when the API vocabulary array only has empty entries', () => {
    const words = getQuestionVocabList({
      vocabulary: [{ word: '', meaning: '' }],
      question_text: 'The invoice is ready for review.',
      options: { A: 'invoice', B: 'reviewed', C: 'ready', D: 'arrival' },
    });

    expect(words.length).toBeGreaterThan(0);
    expect(words.some((item) => item.word.toLowerCase() === 'invoice')).toBe(true);
  });

  describe('getRefinedQuestionType unit tests', () => {
    it('does NOT misclassify Part 6 gap-fill questions starting with Which/What as Câu hỏi What', () => {
      const q5 = {
        part: 6,
        question_number: 5,
        question_text: 'Which option best completes the text?',
        question_type: 'Thì & Thể của động từ',
        topic: 'Thì & Thể của động từ',
      };
      const q6 = {
        part: 6,
        question_number: 6,
        question_text: 'Which option best completes the text?',
        question_type: 'Từ vựng theo ngữ cảnh',
        topic: 'Từ vựng theo ngữ cảnh',
      };
      const q7 = {
        part: 6,
        question_number: 7,
        question_text: 'Which sentence best completes the text?',
        question_type: 'Điền câu vào đoạn',
        topic: 'Điền câu vào đoạn',
      };

      expect(getRefinedQuestionType(q5, 6)).toBe('Thì & Thể của động từ');
      expect(getRefinedQuestionType(q6, 6)).toBe('Từ vựng theo ngữ cảnh');
      expect(getRefinedQuestionType(q7, 6)).toBe('Điền câu vào đoạn');
    });

    it('correctly classifies Part 2 audio questions by question word', () => {
      const qWhere = {
        part: 2,
        question_number: 9,
        question_text: 'Where are the spare keys kept?',
      };
      const qWhat = {
        part: 2,
        question_number: 10,
        question_text: 'What time is the management meeting?',
      };

      expect(getRefinedQuestionType(qWhere, 2)).toBe('Câu hỏi Where');
      expect(getRefinedQuestionType(qWhat, 2)).toBe('Câu hỏi What');
    });
  });

  describe('getPassageGroupType unit tests', () => {
    it('accurately classifies Part 6 Hotel Email passage as Email / Thư tín', () => {
      const passage = {
        passage_text: '<div class="email"><table border="1"><tr><td><b>From:</b></td><td>events@harborview.com</td></tr><tr><td><b>Subject:</b></td><td>Re: Conference Room Reservation</td></tr></table>Dear Ms. Chen, Thank you for contacting Harborview Hotel...</div>',
      };
      const questions = [
        { question_number: 5, question_text: 'Which option best completes the text?' },
        { question_number: 6, question_text: 'Which option best completes the text?' },
      ];

      const result = getPassageGroupType(passage, questions, 6, 'Part 6 · Luyện tập');
      expect(result).toBe('Email / Thư tín');
    });

    it('classifies Part 6 Memo passage as Thông báo nội bộ (Memo)', () => {
      const passage = {
        passage_text: '<p><strong>MEMORANDUM</strong></p><p>To: All staff<br>From: Human Resources</p><p>Please be advised of upcoming policy updates...</p>',
      };
      const questions = [{ question_number: 1, question_text: 'Which option best completes the text?' }];
      expect(getPassageGroupType(passage, questions, 6)).toBe('Thông báo nội bộ (Memo)');
    });

    it('classifies Part 7 passage with single section as Đoạn đơn · Email / Thư tín', () => {
      const passage = {
        passage_text: '<div class="email"><p>From: sales@apex.com</p><p>To: client@work.com</p><p>Subject: Contract Details</p><p>Dear Mr. Smith...</p></div>',
        section: 'single',
      };
      const questions = [{ question_number: 147, section: 'single' }];
      expect(getPassageGroupType(passage, questions, 7)).toBe('Đoạn đơn · Email / Thư tín');
    });

    it('classifies Part 3 passage with graphic questions as Hội thoại có hình / bảng biểu', () => {
      const passage = { passage_text: 'Conversation text' };
      const questions = [
        { question_number: 62, question_text: 'Look at the graphic. Which flight will the man take?' },
      ];
      expect(getPassageGroupType(passage, questions, 3)).toBe('Hội thoại có hình / bảng biểu');
    });
  });

  it('uses the full reading width for Part 5 instead of leaving an empty left pane', () => {
    const question = {
      id: 'part5-layout', part: 5, question_number: 5,
      question_text: 'Which option best completes the sentence?',
      passage_text: 'Mr. Patel will submit ______ expense report.',
      options: { A: 'him', B: 'himself', C: 'his', D: 'he' }, correct_answer: 'C',
    };
    const { container } = render(
      <SettingsProvider>
        <FocusedPracticeRoom title="Part 5 layout" partNumber={5} levelKey="part5-layout" questions={[question] as never} onExit={() => {}} />
      </SettingsProvider>
    );
    const sections = Array.from(container.querySelectorAll('main > section'));
    expect(sections).toHaveLength(2);
    expect(sections[0].className).toContain('hidden');
    expect(sections[1].className).toContain('lg:w-full');
    expect(sections[1].textContent).toContain('Part 5');
  });

  it('lets the mobile practice header and compact listening controls fit without clipped labels', () => {
    const question = {
      id: 'mobile-part1', part: 1, question_number: 3,
      question_text: 'What is the woman doing?',
      audio_url: '/audio/mobile-part1.mp3',
      options: { A: 'She is stacking wood.', B: 'She is opening a door.', C: 'She is carrying a box.', D: 'She is watering plants.' },
      correct_answer: 'A',
    };
    const { container } = render(
      <SettingsProvider>
        <FocusedPracticeRoom title="Part 1 - Level 1 - Under 200" partNumber={1} levelKey="mobile-part1" questions={[question] as never} onExit={() => {}} />
      </SettingsProvider>
    );

    const roomHeader = container.querySelector('header');
    expect(roomHeader?.className).toContain('min-h-13');
    expect(roomHeader?.className).not.toContain(' h-13 ');

    const narrowScreenControls = Array.from(container.querySelectorAll('button.min-h-9'));
    expect(narrowScreenControls.length).toBeGreaterThanOrEqual(3);
    expect(narrowScreenControls.every((button) => button.className.includes('whitespace-nowrap'))).toBe(true);
  });

  it('sends the current question context to the Community question composer', () => {
    const onNavigate = vi.fn();
    const question = {
      id: 'community-q-32', part: 3, question_number: 32,
      question_text: 'What will the speaker do?',
      options: { A: 'Call.', B: 'Wait.', C: 'Leave.', D: 'Travel.' }, correct_answer: 'A',
    };
    render(
      <SettingsProvider>
        <FocusedPracticeRoom title="Community flow" partNumber={3} levelKey="community-flow" questions={[question] as never} onNavigate={onNavigate} onExit={() => {}} />
      </SettingsProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Hỏi bài' }));
    expect(onNavigate).toHaveBeenCalledWith(expect.stringContaining('/community?compose=question'));
    expect(onNavigate).toHaveBeenCalledWith(expect.stringContaining('part=3'));
    expect(onNavigate).toHaveBeenCalledWith(expect.stringContaining('q=32'));
    const draft = JSON.parse(sessionStorage.getItem('toeic_community_question_draft')!);
    expect(draft.attachment).toMatchObject({
      part: 3, number: 32, prompt: 'What will the speaker do?', options: { A: 'Call.' },
    });
    expect(draft.attachment).not.toHaveProperty('correct_answer');
  });

  describe('Component rendering for multi-question passage', () => {
    it('renders exactly ONE group-level Dạng bài badge and does not duplicate it on every question', () => {
      const passageId = 'p6-hotel-reservation';
      const passage = {
        id: passageId,
        part: 6,
        passage_text: '<div class="email">From: events@harborview.com<br>Subject: Re: Conference Room Reservation<br>Dear Ms. Chen, Thank you for contacting Harborview Hotel...</div>',
      };
      const questions = [
        {
          id: 'q5',
          part: 6,
          question_number: 5,
          passage_id: passageId,
          question_text: 'Which option best completes the text?',
          question_type: 'Thì & Thể của động từ',
          topic: 'Thì & Thể của động từ',
          options: { A: 'will be sent', B: 'had sent', C: 'is sending', D: 'was sent' },
          correct_answer: 'A',
        },
        {
          id: 'q6',
          part: 6,
          question_number: 6,
          passage_id: passageId,
          question_text: 'Which option best completes the text?',
          question_type: 'Từ vựng theo ngữ cảnh',
          topic: 'Từ vựng theo ngữ cảnh',
          options: { A: 'permission', B: 'difference', C: 'schedule', D: 'arrival' },
          correct_answer: 'C',
        },
        {
          id: 'q7',
          part: 6,
          question_number: 7,
          passage_id: passageId,
          question_text: 'Which sentence best completes the text?',
          question_type: 'Điền câu vào đoạn',
          topic: 'Điền câu vào đoạn',
          options: { A: 'Sentence A', B: 'Sentence B', C: 'Sentence C', D: 'Sentence D' },
          correct_answer: 'B',
        },
        {
          id: 'q8',
          part: 6,
          question_number: 8,
          passage_id: passageId,
          question_text: 'Which word best completes the text?',
          question_type: 'Đại từ & Từ hạn định',
          topic: 'Đại từ & Từ hạn định',
          options: { A: 'any', B: 'each', C: 'neither', D: 'both' },
          correct_answer: 'A',
        },
      ];

      render(
        <SettingsProvider>
          <FocusedPracticeRoom
            title="Part 6 · Luyện tập"
            partNumber={6}
            levelBadge="Level 1"
            questions={questions as never}
            passages={[passage] as never}
            onExit={() => {}}
          />
        </SettingsProvider>
      );

      // 1. Exactly ONE badge with "🏷️ Dạng bài:" in the entire room
      const badgeElements = screen.getAllByText(/🏷️ Dạng bài:/);
      expect(badgeElements).toHaveLength(1);

      // 2. The single badge displays "Email / Thư tín"
      expect(screen.getByText('Email / Thư tín')).toBeTruthy();

      // 3. "Câu hỏi What" must NOT appear anywhere in the room
      expect(screen.queryByText(/Câu hỏi What/)).toBeNull();

      // 4. Questions 5, 6, 7, 8 are all rendered
      expect(screen.getByText('5.')).toBeTruthy();
      expect(screen.getByText('6.')).toBeTruthy();
      expect(screen.getByText('7.')).toBeTruthy();
      expect(screen.getByText('8.')).toBeTruthy();
    });

    it('groups Part 6 passage with 4 blanks together, links blank numbers from text and displays all 4 questions', () => {
      const passageId = 'p6_clothing_rental';
      const passageText = '<p>(March 8) - Clothing rental services ... found in a ------- (131) range of stores. A major reason is shopper ------- (132) shaped by concern. Services have helped ------- (133). Industry will continue to grow. ------- (134)</p>';
      const questions = [
        {
          id: 'q165',
          part: 6,
          question_number: 165,
          source_question_number: 131,
          passage_id: passageId,
          passage_text: passageText,
          question_text: 'Questions 131-134 refer to the following article.',
          options: { A: 'distant', B: 'wide', C: 'frequent', D: 'various' },
          correct_answer: 'B',
        },
        {
          id: 'q166',
          part: 6,
          question_number: 166,
          source_question_number: 132,
          passage_id: passageId,
          passage_text: passageText,
          question_text: '',
          options: { A: 'expect', B: 'expected', C: 'expecting', D: 'expectations' },
          correct_answer: 'D',
        },
        {
          id: 'q167',
          part: 6,
          question_number: 167,
          source_question_number: 133,
          passage_id: passageId,
          passage_text: passageText,
          question_text: '',
          options: { A: 'as well', B: 'too much', C: 'so that', D: 'in order' },
          correct_answer: 'A',
        },
        {
          id: 'q168',
          part: 6,
          question_number: 168,
          source_question_number: 134,
          passage_id: passageId,
          passage_text: passageText,
          question_text: '',
          options: {
            A: 'Also, she has rented several dresses for her own trips.',
            B: 'These prices will remain the same throughout next year.',
            C: 'Many customers prefer purchasing traditional products.',
            D: 'The annual conference will be held next Tuesday morning.',
          },
          correct_answer: 'A',
        },
      ];

      render(
        <SettingsProvider>
          <FocusedPracticeRoom
            title="Part 6 - Level 1"
            partNumber={6}
            levelBadge="Level 1"
            questions={questions as never}
            onExit={() => {}}
          />
        </SettingsProvider>
      );

      // 1. Header shows 4 related questions, NOT 1
      expect(screen.getByText(/4 câu hỏi liên quan/i)).toBeTruthy();

      // 2. All 4 question numbers render in right pane
      expect(screen.getByText('165.')).toBeTruthy();
      expect(screen.getByText('166.')).toBeTruthy();
      expect(screen.getByText('167.')).toBeTruthy();
      expect(screen.getByText('168.')).toBeTruthy();

      // 3. Question prompts match the blank numbers in the reading text (131, 132, 133, 134)
      expect(screen.getByText(/vị trí \(131\)/i)).toBeTruthy();
      expect(screen.getByText(/vị trí \(132\)/i)).toBeTruthy();
      expect(screen.getByText(/vị trí \(133\)/i)).toBeTruthy();
      expect(screen.getByText(/vị trí \(134\)/i)).toBeTruthy();

      // 4. Question 134 (options are full sentences) prompts for "Chọn câu thích hợp"
      expect(screen.getByText(/Chọn câu thích hợp nhất để điền vào vị trí \(134\):/i)).toBeTruthy();

      // 5. Blanks 131-133 prompt for "Chọn từ/cụm từ thích hợp"
      expect(screen.getByText(/Chọn từ\/cụm từ thích hợp nhất để điền vào vị trí \(131\):/i)).toBeTruthy();
    });

    it('renders clean prompt for Part 7 questions when question_text is missing or generic', () => {
      const passageId = 'p7_notice';
      const passageText = '<p>Notice: The elevator will be under maintenance on Saturday.</p>';
      const questions = [
        {
          id: 'q181',
          part: 7,
          question_number: 181,
          passage_id: passageId,
          passage_text: passageText,
          question_text: '',
          options: { A: 'On Friday', B: 'On Saturday', C: 'On Sunday', D: 'On Monday' },
          correct_answer: 'B',
        },
        {
          id: 'q182',
          part: 7,
          question_number: 182,
          passage_id: passageId,
          passage_text: passageText,
          question_text: 'Câu 182:',
          options: { A: 'Maintenance', B: 'Renovation', C: 'Inspection', D: 'Cleaning' },
          correct_answer: 'A',
        },
      ];

      render(
        <SettingsProvider>
          <FocusedPracticeRoom
            title="Part 7 - Level 1"
            partNumber={7}
            levelBadge="Level 1"
            questions={questions as never}
            onExit={() => {}}
          />
        </SettingsProvider>
      );

      // Must NOT display "Câu hỏi 181:" or "Chọn từ/câu thích hợp điền vào vị trí [181]:"
      expect(screen.queryByText(/điền vào vị trí/i)).toBeNull();

      // Both questions display fallback prompt
      const prompts = screen.getAllByText(/Đọc đoạn văn và chọn phương án trả lời đúng:/i);
      expect(prompts).toHaveLength(2);
    });

    it('groups non-adjacent questions sharing the same passage_id into one complete Part 6 passage', () => {
      const passageA = 'p6_passage_a';
      const passageB = 'p6_passage_b';
      const questions = [
        {
          id: 'a1',
          part: 6,
          question_number: 131,
          source_question_number: 131,
          passage_id: passageA,
          passage_text: '<p>Passage A ------- (131) ------- (132) ------- (133) ------- (134)</p>',
          question_text: '',
          options: { A: 'one', B: 'two', C: 'three', D: 'four' },
          correct_answer: 'A',
        },
        {
          id: 'b1',
          part: 6,
          question_number: 135,
          source_question_number: 135,
          passage_id: passageB,
          passage_text: '<p>Passage B ------- (135) ------- (136) ------- (137) ------- (138)</p>',
          question_text: '',
          options: { A: 'red', B: 'blue', C: 'green', D: 'yellow' },
          correct_answer: 'B',
        },
        {
          id: 'a2',
          part: 6,
          question_number: 132,
          source_question_number: 132,
          passage_id: passageA,
          passage_text: '<p>Passage A ------- (131) ------- (132) ------- (133) ------- (134)</p>',
          question_text: '',
          options: { A: 'run', B: 'runs', C: 'ran', D: 'running' },
          correct_answer: 'B',
        },
        {
          id: 'a3',
          part: 6,
          question_number: 133,
          source_question_number: 133,
          passage_id: passageA,
          passage_text: '<p>Passage A ------- (131) ------- (132) ------- (133) ------- (134)</p>',
          question_text: '',
          options: { A: 'in', B: 'on', C: 'at', D: 'by' },
          correct_answer: 'C',
        },
        {
          id: 'a4',
          part: 6,
          question_number: 134,
          source_question_number: 134,
          passage_id: passageA,
          passage_text: '<p>Passage A ------- (131) ------- (132) ------- (133) ------- (134)</p>',
          question_text: '',
          options: { A: 'Sentence A.', B: 'Sentence B.', C: 'Sentence C.', D: 'Sentence D.' },
          correct_answer: 'D',
        },
      ];

      render(
        <SettingsProvider>
          <FocusedPracticeRoom
            title="Part 6 - Topic"
            partNumber={6}
            levelBadge="Part 6"
            questions={questions as never}
            onExit={() => {}}
          />
        </SettingsProvider>
      );

      expect(screen.getByText(/4 câu hỏi liên quan/i)).toBeTruthy();
      expect(screen.getByText('131.')).toBeTruthy();
      expect(screen.getByText('134.')).toBeTruthy();
    });
  });
});
