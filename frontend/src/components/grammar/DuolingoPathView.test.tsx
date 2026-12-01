// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DuolingoPathView } from './DuolingoPathView';
import { grammarProgressService } from '../../services/grammarProgressService';
import type { GrammarTopic } from '../../types';

afterEach(cleanup);

it('uses a wider roadmap container on tablet and desktop breakpoints', () => {
  const topic = { id: 'noun', title_vi: 'Danh từ', title_en: 'Nouns' } as GrammarTopic;
  render(<DuolingoPathView topics={[topic]} allNodes={grammarProgressService.getLessonNodes(topic)}
    progress={{ userId: 1, hearts: 10, nodes: {}, skippedTopics: [], totalXp: 0 }}
    isVip={false} onSelectTopic={vi.fn()} onOpenNode={vi.fn()} />);
  const roadmap = screen.getByTestId('duolingo-path');
  expect(roadmap.className).toContain('max-w-xl');
  expect(roadmap.className).toContain('md:max-w-3xl');
  expect(roadmap.className).toContain('lg:max-w-4xl');
});

it('shows lesson names before opening a node and restores focus after closing preview', () => {
  const topic = { id: 'noun', title_vi: 'Danh từ', title_en: 'Nouns' } as GrammarTopic;
  const nodes = grammarProgressService.getLessonNodes(topic);
  render(<DuolingoPathView topics={[topic]} allNodes={nodes}
    progress={{ userId: 1, hearts: 10, nodes: {}, skippedTopics: [], totalXp: 0 }}
    isVip={false} onSelectTopic={vi.fn()} onOpenNode={vi.fn()} />);
  for (const node of nodes) {
    expect(screen.getByText(node.title)).toBeTruthy();
    expect(screen.getByText(node.subtitle)).toBeTruthy();
  }
  const button = screen.getByRole('button', { name: nodes[0].title });
  fireEvent.click(button);
  fireEvent.click(screen.getByRole('button', { name: 'Đóng xem trước bài học' }));
  expect(document.activeElement).toBe(button);
});

it('closes grammar lesson preview on Escape key or outside click', () => {
  const topic = { id: 'noun', title_vi: 'Danh từ', title_en: 'Nouns' } as GrammarTopic;
  const nodes = grammarProgressService.getLessonNodes(topic);
  render(<DuolingoPathView topics={[topic]} allNodes={nodes}
    progress={{ userId: 1, hearts: 10, nodes: {}, skippedTopics: [], totalXp: 0 }}
    isVip={false} onSelectTopic={vi.fn()} onOpenNode={vi.fn()} />);
  const button = screen.getByRole('button', { name: nodes[0].title });

  // 1. Escape key
  fireEvent.click(button);
  expect(screen.getByTestId('grammar-lesson-preview')).toBeTruthy();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByTestId('grammar-lesson-preview')).toBeNull();

  // 2. Outside click
  fireEvent.click(button);
  expect(screen.getByTestId('grammar-lesson-preview')).toBeTruthy();
  fireEvent.mouseDown(document.body);
  expect(screen.queryByTestId('grammar-lesson-preview')).toBeNull();
});

it('offers a per-node fast pass inside the selected lesson circle preview', () => {
  const topic = { id: 'noun', title_vi: 'Danh tá»«', title_en: 'Nouns' } as GrammarTopic;
  const nodes = grammarProgressService.getLessonNodes(topic);
  const onSkipNode = vi.fn();
  render(<DuolingoPathView topics={[topic]} allNodes={nodes}
    progress={{ userId: 1, hearts: 10, nodes: {}, skippedTopics: [], totalXp: 0 }}
    isVip={false} onSelectTopic={vi.fn()} onOpenNode={vi.fn()} onSkipNode={onSkipNode} />);
  fireEvent.click(screen.getByRole('button', { name: nodes[0].title }));
  fireEvent.click(screen.getByRole('button', { name: 'Học vượt ô này' }));
  expect(onSkipNode).toHaveBeenCalledWith(nodes[0], topic);
});
