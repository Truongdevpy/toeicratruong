import { publicStudyId } from './publicStudyId';
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  parseMockTestDeeplink,
  buildMockTestDeeplink,
  copyTextToClipboard,
  MockTestDeeplinkParams,
} from './deeplink';

describe('Mock Test Deeplink Utilities & Bidirectional Mapping', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/mock-tests');
  });

  afterEach(() => {
    window.history.replaceState({}, '', '/mock-tests');
  });

  it('builds canonical deeplinks for each test mode and practice parts', () => {
    const baseUrl = 'http://localhost:5173';
    const testId = 'study4_6852';

    // 1. Direct Test Modal
    const modalUrl = buildMockTestDeeplink(baseUrl, { testId });
    expect(modalUrl).toBe('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6');

    // 2. Direct Practice Modal Tab
    const practiceModalUrl = buildMockTestDeeplink(baseUrl, { testId, tab: 'practice' });
    expect(practiceModalUrl).toBe('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6&tab=practice');

    // 3. Exam Modes: Full Test, Listening, Reading, Custom Parts
    const fullExamUrl = buildMockTestDeeplink(baseUrl, { testId, mode: 'full' });
    expect(fullExamUrl).toBe('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6&mode=full');

    const listeningExamUrl = buildMockTestDeeplink(baseUrl, { testId, mode: 'listening' });
    expect(listeningExamUrl).toBe('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6&mode=listening');

    const readingExamUrl = buildMockTestDeeplink(baseUrl, { testId, mode: 'reading' });
    expect(readingExamUrl).toBe('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6&mode=reading');

    const partsExamUrl = buildMockTestDeeplink(baseUrl, { testId, mode: 'parts', parts: [1, 2] });
    expect(partsExamUrl).toBe('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6&mode=parts&parts=1%2C2');

    // 4. Practice Session (All 7 parts or selected parts)
    const practicePartsUrl = buildMockTestDeeplink(baseUrl, {
      testId,
      mode: 'practice',
      parts: [1, 2, 5],
    });
    expect(practicePartsUrl).toBe('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6&mode=practice&parts=1%2C2%2C5');

    // 5. History and Progress Tabs
    expect(buildMockTestDeeplink(baseUrl, { tab: 'progress' })).toBe(
      'http://localhost:5173/mock-tests?tab=progress'
    );
    expect(buildMockTestDeeplink(baseUrl, { tab: 'test_history' })).toBe(
      'http://localhost:5173/mock-tests?tab=test_history'
    );
    expect(buildMockTestDeeplink(baseUrl, { tab: 'question_history' })).toBe(
      'http://localhost:5173/mock-tests?tab=question_history'
    );
  });

  it('correctly round-trips params through build and parse', () => {
    const testCases: MockTestDeeplinkParams[] = [
      { testId: 'study4_6852', mode: 'full' },
      { testId: 'dautoeic_test_02', mode: 'listening' },
      { testId: 'ets_2024_test_01', mode: 'reading' },
      { testId: 'ets_2024_test_01', mode: 'parts', parts: [1, 2] },
      { testId: 'study4_6852', mode: 'practice', parts: [1, 2, 3, 4] },
      { testId: 'dautoeic_abc', tab: 'practice' },
      { tab: 'test_history' },
      { tab: 'question_history' },
      { series: 'ets_2024', q: 'test 1' },
    ];

    testCases.forEach((params) => {
      const url = buildMockTestDeeplink('http://localhost:5173', params);
      const search = url.split('?')[1] || '';
      const parsed = parseMockTestDeeplink(`?${search}`);

      if (params.testId) expect(parsed.testId).toBe(publicStudyId(params.testId));
      if (params.mode) expect(parsed.mode).toBe(params.mode);
      if (params.parts) expect(parsed.parts).toEqual(params.parts);
      if (params.tab) expect(parsed.tab).toBe(params.tab);
      if (params.series) expect(parsed.series).toBe(params.series);
      if (params.q) expect(parsed.q).toBe(params.q);
    });
  });

  it('supports aliases and query flexibility for robust user sharing', () => {
    // 1. ?test_id alias
    const p1 = parseMockTestDeeplink('?test_id=study4_6852&action=practice&parts=1,2');
    expect(p1.testId).toBe('study4_6852');
    expect(p1.mode).toBe('practice');
    expect(p1.parts).toEqual([1, 2]);

    // 2. ?id alias and single part
    const p2 = parseMockTestDeeplink('?id=ets_test_05&mode=parts&part=5');
    expect(p2.testId).toBe('ets_test_05');
    expect(p2.mode).toBe('parts');
    expect(p2.parts).toEqual([5]);

    // 3. ?action=practice without explicit mode
    const p3 = parseMockTestDeeplink('?test=test_123&action=practice');
    expect(p3.testId).toBe('test_123');
    expect(p3.mode).toBe('practice');
    expect(p3.action).toBe('practice');
  });

  it('successfully copies text to clipboard or falls back safely', async () => {
    const success = await copyTextToClipboard('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6');
    expect(typeof success).toBe('boolean');
  });
});
