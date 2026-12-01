// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { VOCAB_UNITS } from '../components/vocabulary/VocabPathView';
import { parseGrammarDeeplink, parseVocabDeeplink, buildGrammarDeeplink, buildVocabDeeplink } from './deeplink';

describe('Grammar & Vocabulary Deeplink Integration', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    window.history.replaceState({}, '', '/');
  });

  it('correctly maps all 48 vocabulary lesson nodes in VOCAB_UNITS to unique deeplinks', () => {
    const urls = new Set<string>();
    VOCAB_UNITS.forEach((unit) => {
      unit.nodes.forEach((node) => {
        const url = buildVocabDeeplink('http://localhost:5173', node.id, unit.id, node.nodeIndex);
        expect(urls.has(url)).toBe(false);
        urls.add(url);

        const parsed = parseVocabDeeplink(url.split('?')[1]);
        expect(parsed.unitId).toBe(unit.id);
        expect(parsed.nodeId).toBe(node.id);
        expect(parsed.lessonIndex).toBe(node.nodeIndex);
      });
    });
    expect(urls.size).toBe(48);
  });

  it('correctly builds and parses grammar lesson deeplinks across all 5 nodes of a topic', () => {
    const topicId = 'd62945da-345b-4dad-bc21-bc9f1f07cd74';
    for (let i = 0; i < 5; i++) {
      const nodeId = `${topicId}-node-${i}`;
      const url = buildGrammarDeeplink('http://localhost:5173', topicId, nodeId, i);
      const search = url.split('?')[1];
      const parsed = parseGrammarDeeplink(search);

      expect(parsed.topicId).toBe(topicId);
      expect(parsed.nodeId).toBe(nodeId);
      expect(parsed.lessonIndex).toBe(i);
    }
  });

  it('restores vocabulary node v_u1_n1 from URL query', () => {
    const search = '?unit=unit_1&node=v_u1_n1&lesson=1';
    const parsed = parseVocabDeeplink(search);

    const unit = VOCAB_UNITS.find((u) => u.id === parsed.unitId);
    expect(unit).toBeDefined();

    const targetNode = unit?.nodes.find((n) => n.id === parsed.nodeId);
    expect(targetNode).toBeDefined();
    expect(targetNode?.title).toBe('Thuật ngữ Hợp đồng');
    expect(targetNode?.unitIndex).toBe(1);
    expect(targetNode?.nodeIndex).toBe(0);
  });
});
