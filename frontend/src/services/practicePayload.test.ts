import { expect, it } from 'vitest';
import { expandPracticePayload } from './practicePayload';

it('restores shared passage text and reconnects questions to their passage', () => {
  const payload = {
    total: 2,
    passage_texts: ['Document A\n\nDocument B', 'Document A', 'Document B'],
    questions: [{ id: 'a', passage_text: 0, passages: [1, 2], transcript: '' }, { id: 'b', passage_text: 0 }],
    passages: [{ id: 'combined', passage_text: 0, questions: [0, 1] }],
  };
  const result = expandPracticePayload(payload);
  expect(result.total).toBe(2);
  expect(result.questions[0].passages).toEqual(['Document A', 'Document B']);
  expect(result.passages[0].passage_text).toBe('Document A\n\nDocument B');
  expect(result.passages[0].questions[0]).toBe(result.questions[0]);
  expect(result.passages[0].questions[1]).toBe(result.questions[1]);
  expect(expandPracticePayload(result)).toBe(result);
});
