// -*- coding: utf-8 -*-
/**
 * Utility functions for Grammar and Vocabulary Deeplinking
 */

import { getMockTestRoute, publicStudyId } from './publicStudyId';

export { getMockTestRoute };

export function getMockTestIdFromPath(pathname: string): string | undefined {
  return getMockTestRoute(pathname)?.testId;
}

export interface GrammarDeeplinkParams {
  topicId?: string | null;
  nodeId?: string | null;
  lessonIndex?: number | null;
  view?: 'path' | 'list' | null;
}

export interface VocabDeeplinkParams {
  unitId?: string | null;
  nodeId?: string | null;
  lessonIndex?: number | null;
  tab?: 'path' | 'list' | 'saved' | 'review' | null;
  topic?: string | null;
}

/**
 * Safely copy text to clipboard with fallback for older browsers/sandboxed iframes
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-9999px';
    textArea.style.top = '0';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const success = document.execCommand('copy');
    document.body.removeChild(textArea);
    return success;
  } catch {
    return false;
  }
}

/**
 * Build Grammar Deeplink URL
 */
function getLinkOrigin(baseUrl: string): string {
  if (baseUrl) return baseUrl;
  if (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null') {
    return window.location.origin;
  }
  return '';
}

export function buildGrammarDeeplink(
  baseUrl: string,
  topicId: string,
  nodeId?: string,
  lessonIndex?: number,
  view?: 'path' | 'list'
): string {
  const origin = getLinkOrigin(baseUrl);
  const url = new URL('/practice/grammar', origin || 'https://example.invalid');
  if (topicId) url.searchParams.set('topic', topicId);
  if (nodeId) url.searchParams.set('node', nodeId);
  if (typeof lessonIndex === 'number' && lessonIndex >= 0) {
    url.searchParams.set('lesson', String(lessonIndex + 1));
  }
  if (view && view !== 'path') {
    url.searchParams.set('view', view);
  }
  return origin ? url.toString() : `${url.pathname}${url.search}`;
}

/**
 * Parse Grammar search query string
 */
export function parseGrammarDeeplink(search: string): GrammarDeeplinkParams {
  const p = new URLSearchParams(search);
  const topicId = p.get('topic') || p.get('unit');
  const nodeId = p.get('node');
  const lesson = p.get('lesson');
  const viewParam = p.get('view') || p.get('tab');
  const view = viewParam === 'list' ? 'list' : viewParam === 'path' ? 'path' : null;
  const lessonIndex = lesson ? parseInt(lesson, 10) - 1 : null;

  return {
    topicId: topicId || null,
    nodeId: nodeId || null,
    lessonIndex: typeof lessonIndex === 'number' && !isNaN(lessonIndex) ? lessonIndex : null,
    view,
  };
}

/**
 * Build Vocabulary Deeplink URL
 */
export function buildVocabDeeplink(
  baseUrl: string,
  nodeId?: string,
  unitId?: string,
  lessonIndex?: number,
  tab?: 'path' | 'list' | 'saved' | 'review'
): string {
  const origin = getLinkOrigin(baseUrl);
  const url = new URL('/practice/vocabulary', origin || 'https://example.invalid');
  if (unitId) url.searchParams.set('unit', unitId);
  if (nodeId) url.searchParams.set('node', nodeId);
  if (typeof lessonIndex === 'number' && lessonIndex >= 0) {
    url.searchParams.set('lesson', String(lessonIndex + 1));
  }
  if (tab && tab !== 'path') {
    url.searchParams.set('tab', tab);
  }
  return origin ? url.toString() : `${url.pathname}${url.search}`;
}

/**
 * Parse Vocabulary search query string
 */
export function parseVocabDeeplink(search: string): VocabDeeplinkParams {
  const p = new URLSearchParams(search);
  const unitId = p.get('unit');
  const nodeId = p.get('node');
  const lesson = p.get('lesson');
  const tabParam = p.get('tab') || p.get('view');
  const topic = p.get('topic');

  const lessonIndex = lesson ? parseInt(lesson, 10) - 1 : null;
  let tab: VocabDeeplinkParams['tab'] = null;
  if (tabParam === 'list' || tabParam === 'saved' || tabParam === 'review' || tabParam === 'path') {
    tab = tabParam;
  }

  return {
    unitId: unitId || null,
    nodeId: nodeId || null,
    lessonIndex: typeof lessonIndex === 'number' && !isNaN(lessonIndex) ? lessonIndex : null,
    tab,
    topic: topic || null,
  };
}

export interface MockTestDeeplinkParams {
  testId?: string | null;
  mode?: 'full' | 'listening' | 'reading' | 'parts' | 'part' | 'practice' | null;
  parts?: number[] | null;
  tab?: 'catalog' | 'progress' | 'test_history' | 'question_history' | 'exam' | 'practice' | null;
  action?: 'exam' | 'practice' | 'modal' | null;
  series?: string | null;
  q?: string | null;
}

/**
 * Build Mock Test & Practice Deeplink URL
 */
export function buildMockTestDeeplink(
  baseUrl: string,
  params: MockTestDeeplinkParams
): string {
  const origin = getLinkOrigin(baseUrl);
  const url = new URL('/mock-tests', origin || 'https://example.invalid');
  if (params.testId) {
    url.searchParams.set('test', publicStudyId(params.testId));
  }
  if (params.mode) {
    url.searchParams.set('mode', params.mode);
  }
  if (params.parts && params.parts.length > 0) {
    url.searchParams.set('parts', params.parts.join(','));
  }
  if (params.tab && params.tab !== 'catalog') {
    url.searchParams.set('tab', params.tab);
  }
  if (params.action) {
    url.searchParams.set('action', params.action);
  }
  if (params.series && params.series !== 'all') {
    url.searchParams.set('series', params.series);
  }
  if (params.q) {
    url.searchParams.set('q', params.q);
  }
  return origin ? url.toString() : `${url.pathname}${url.search}`;
}

/**
 * Parse Mock Test search query string
 */
export function parseMockTestDeeplink(search: string): MockTestDeeplinkParams {
  const p = new URLSearchParams(search);
  const testId = p.get('test') || p.get('testId') || p.get('test_id') || p.get('id');
  const rawMode = (p.get('mode') || p.get('type') || '').toLowerCase();
  let mode: MockTestDeeplinkParams['mode'] = null;
  if (
    rawMode === 'full' ||
    rawMode === 'listening' ||
    rawMode === 'reading' ||
    rawMode === 'parts' ||
    rawMode === 'part' ||
    rawMode === 'practice'
  ) {
    mode = rawMode as MockTestDeeplinkParams['mode'];
  }

  const rawAction = (p.get('action') || p.get('act') || '').toLowerCase();
  let action: MockTestDeeplinkParams['action'] = null;
  if (rawAction === 'exam' || rawAction === 'practice' || rawAction === 'modal') {
    action = rawAction as MockTestDeeplinkParams['action'];
  }

  // If action is practice and mode not set, default mode to practice
  if (action === 'practice' && !mode) {
    mode = 'practice';
  }

  const partsParam = p.get('parts') || p.get('part') || p.get('sections');
  let parts: number[] | null = null;
  if (partsParam) {
    parts = partsParam
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n) && n >= 1 && n <= 7);
    if (parts.length === 0) parts = null;
  }

  const tabParam = (p.get('tab') || p.get('view') || '').toLowerCase();
  let tab: MockTestDeeplinkParams['tab'] = null;
  if (
    tabParam === 'catalog' ||
    tabParam === 'progress' ||
    tabParam === 'test_history' ||
    tabParam === 'question_history' ||
    tabParam === 'exam' ||
    tabParam === 'practice'
  ) {
    tab = tabParam as MockTestDeeplinkParams['tab'];
  }

  const series = p.get('series');
  const q = p.get('q') || p.get('search');

  return {
    testId: testId || null,
    mode,
    parts,
    tab,
    action,
    series: series || null,
    q: q || null,
  };
}
