// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { VocabPathView, VOCAB_UNITS } from './VocabPathView';

afterEach(cleanup);

it('uses a wider roadmap container on tablet and desktop breakpoints', () => {
  render(<VocabPathView progress={{ userId: 1, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }} onSelectNode={() => {}} />);
  const roadmap = screen.getByTestId('vocab-path');
  expect(roadmap.className).toContain('max-w-xl');
  expect(roadmap.className).toContain('md:max-w-3xl');
  expect(roadmap.className).toContain('lg:max-w-4xl');
});

it('offers a per-node fast pass from the circular lesson preview', () => {
  const onFastPassNode = vi.fn();
  render(<VocabPathView progress={{ userId: 1, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }} onSelectNode={() => {}} onFastPassNode={onFastPassNode} />);
  const title = screen.getByText(VOCAB_UNITS[0].nodes[0].title);
  fireEvent.click(title.parentElement!.parentElement!.querySelector('button')!);
  fireEvent.click(screen.getByRole('button', { name: 'Học vượt ô này' }));
  expect(onFastPassNode).toHaveBeenCalledWith(VOCAB_UNITS[0].nodes[0]);
});

it('raises the transformed lesson ancestor above the sticky unit and keeps actions usable', () => {
  Element.prototype.scrollIntoView = vi.fn();
  const onSelectNode = vi.fn();
  render(<VocabPathView progress={{ userId: 1, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }} onSelectNode={onSelectNode} />);
  const title = screen.getByText(VOCAB_UNITS[0].nodes[0].title);
  const node = title.parentElement!.parentElement!;
  const button = node.querySelector('button')!;
  fireEvent.click(button);
  expect(node.className).toContain('z-30');
  expect(screen.getByRole('dialog').className).toContain('bottom-full');
  const closeBtn = screen.getByRole('button', { name: 'Đóng thông tin bài học' });
  expect(closeBtn.className).toContain('z-20');
  fireEvent.click(closeBtn);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(node.className).toContain('z-0');
  fireEvent.click(button);
  fireEvent.click(screen.getByRole('button', { name: /BẮT ĐẦU/ }));
  expect(onSelectNode).toHaveBeenCalledWith(VOCAB_UNITS[0].nodes[0]);
});

it('closes the dialog on Escape key press or outside click', () => {
  Element.prototype.scrollIntoView = vi.fn();
  render(<VocabPathView progress={{ userId: 1, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }} onSelectNode={() => {}} />);
  const title = screen.getByText(VOCAB_UNITS[0].nodes[0].title);
  const button = title.parentElement!.parentElement!.querySelector('button')!;
  
  // 1. Test Escape
  fireEvent.click(button);
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();

  // 2. Test outside click
  fireEvent.click(button);
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.mouseDown(document.body);
  expect(screen.queryByRole('dialog')).toBeNull();
});
