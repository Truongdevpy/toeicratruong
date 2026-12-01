// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import {
  buildGrammarDeeplink,
  parseGrammarDeeplink,
  buildVocabDeeplink,
  parseVocabDeeplink,
  buildMockTestDeeplink,
  parseMockTestDeeplink
} from './deeplink';

describe('Grammar and Vocabulary Deeplink Utilities', () => {
  describe('Grammar Deeplinks', () => {
    it('builds a full grammar lesson deeplink', () => {
      const url = buildGrammarDeeplink(
        'http://localhost:5173',
        'd62945da-nouns',
        'd62945da-nouns-node-0',
        0,
        'path'
      );
      expect(url).toBe('http://localhost:5173/practice/grammar?topic=d62945da-nouns&node=d62945da-nouns-node-0&lesson=1');
    });

    it('builds a list view topic deeplink', () => {
      const url = buildGrammarDeeplink(
        'http://localhost:5173',
        'tenses-present-perfect',
        undefined,
        undefined,
        'list'
      );
      expect(url).toBe('http://localhost:5173/practice/grammar?topic=tenses-present-perfect&view=list');
    });

    it('parses grammar search query with topic, node, and lesson', () => {
      const search = '?topic=d62945da-nouns&node=d62945da-nouns-node-1&lesson=2';
      const parsed = parseGrammarDeeplink(search);
      expect(parsed.topicId).toBe('d62945da-nouns');
      expect(parsed.nodeId).toBe('d62945da-nouns-node-1');
      expect(parsed.lessonIndex).toBe(1);
    });

    it('parses grammar query with view mode list', () => {
      const search = '?topic=adjectives&view=list';
      const parsed = parseGrammarDeeplink(search);
      expect(parsed.topicId).toBe('adjectives');
      expect(parsed.view).toBe('list');
      expect(parsed.nodeId).toBeNull();
    });
  });

  describe('Vocabulary Deeplinks', () => {
    it('builds a full vocabulary lesson deeplink', () => {
      const url = buildVocabDeeplink(
        'http://localhost:5173',
        'v_u1_n1',
        'unit_1',
        0
      );
      expect(url).toBe('http://localhost:5173/practice/vocabulary?unit=unit_1&node=v_u1_n1&lesson=1');
    });

    it('parses vocabulary search query with unit, node, and lesson', () => {
      const search = '?unit=unit_1&node=v_u1_n1&lesson=1';
      const parsed = parseVocabDeeplink(search);
      expect(parsed.unitId).toBe('unit_1');
      expect(parsed.nodeId).toBe('v_u1_n1');
      expect(parsed.lessonIndex).toBe(0);
    });

    it('parses vocabulary search query with tab=list and topic', () => {
      const search = '?tab=list&topic=contract';
      const parsed = parseVocabDeeplink(search);
      expect(parsed.tab).toBe('list');
      expect(parsed.topic).toBe('contract');
      expect(parsed.nodeId).toBeNull();
    });
  });

  describe('Mock Test Deeplinks', () => {
    it('builds a test modal deeplink', () => {
      const url = buildMockTestDeeplink('http://localhost:5173', { testId: 'study4_6852' });
      expect(url).toBe('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6');
    });

    it('builds a test modal practice tab deeplink', () => {
      const url = buildMockTestDeeplink('http://localhost:5173', { testId: 'study4_6852', tab: 'practice' });
      expect(url).toBe('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6&tab=practice');
    });

    it('builds an exam full test deeplink', () => {
      const url = buildMockTestDeeplink('http://localhost:5173', { testId: 'study4_6852', mode: 'full' });
      expect(url).toBe('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6&mode=full');
    });

    it('builds an exam listening test deeplink', () => {
      const url = buildMockTestDeeplink('http://localhost:5173', { testId: 'study4_6852', mode: 'listening' });
      expect(url).toBe('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6&mode=listening');
    });

    it('builds an exam parts test deeplink', () => {
      const url = buildMockTestDeeplink('http://localhost:5173', { testId: 'study4_6852', mode: 'parts', parts: [1, 2] });
      expect(url).toBe('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6&mode=parts&parts=1%2C2');
    });

    it('builds a practice session deeplink with specific parts', () => {
      const url = buildMockTestDeeplink('http://localhost:5173', {
        testId: 'study4_6852',
        mode: 'practice',
        parts: [1, 2, 5],
      });
      expect(url).toBe('http://localhost:5173/mock-tests?test=bai-0390a9b8e7b927d6&mode=practice&parts=1%2C2%2C5');
    });

    it('builds catalog tab deeplinks', () => {
      expect(buildMockTestDeeplink('http://localhost:5173', { tab: 'test_history' })).toBe(
        'http://localhost:5173/mock-tests?tab=test_history'
      );
      expect(buildMockTestDeeplink('http://localhost:5173', { tab: 'progress' })).toBe(
        'http://localhost:5173/mock-tests?tab=progress'
      );
    });

    it('parses mock test search query with test and mode', () => {
      const search = '?test=study4_6852&mode=full';
      const parsed = parseMockTestDeeplink(search);
      expect(parsed.testId).toBe('study4_6852');
      expect(parsed.mode).toBe('full');
      expect(parsed.parts).toBeNull();
    });

    it('parses mock test search query with testId alias and parts', () => {
      const search = '?testId=dautoeic_test_01&mode=parts&parts=1,2,3';
      const parsed = parseMockTestDeeplink(search);
      expect(parsed.testId).toBe('dautoeic_test_01');
      expect(parsed.mode).toBe('parts');
      expect(parsed.parts).toEqual([1, 2, 3]);
    });

    it('parses practice action deeplink with parts', () => {
      const search = '?test=study4_6852&action=practice&parts=1,2';
      const parsed = parseMockTestDeeplink(search);
      expect(parsed.testId).toBe('study4_6852');
      expect(parsed.mode).toBe('practice');
      expect(parsed.action).toBe('practice');
      expect(parsed.parts).toEqual([1, 2]);
    });

    it('parses tab deeplink query', () => {
      const search = '?tab=test_history';
      const parsed = parseMockTestDeeplink(search);
      expect(parsed.tab).toBe('test_history');
      expect(parsed.testId).toBeNull();
    });
  });

    it('uses window.location.origin as fallback when baseUrl is empty', () => {
      const url = buildGrammarDeeplink('', 'nouns');
      expect(url.startsWith(`${window.location.origin}/practice/grammar`)).toBe(true);
    });
});
