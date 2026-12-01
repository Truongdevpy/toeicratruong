import { describe, it, expect } from 'vitest';
import { getNavGroups, getBottomTabs, getActiveBottomTabId, isRouteActive } from './navConfig';

describe('navConfig', () => {
  it('includes Video Lessons in the study group and subItems under Luyện kỹ năng', () => {
    const groups = getNavGroups('vi');
    expect(groups.map((g) => g.id)).toEqual(['study', 'progress', 'account']);
    const studyGroup = groups.find((g) => g.id === 'study');
    expect(studyGroup).toBeDefined();

    const videoItem = studyGroup?.items.find((item) => item.id === 'videos');
    expect(videoItem).toBeDefined();
    expect(videoItem?.path).toBe('/videos');
    expect(videoItem?.label).toBe('Video b\u00e0i gi\u1ea3ng');

    const practiceHub = studyGroup?.items.find((item) => item.id === 'practice-hub');
    expect(practiceHub?.subItems?.length).toBe(8);
  });

  it('provides English labels when lang is en', () => {
    const groups = getNavGroups('en');
    const studyGroup = groups.find((g) => g.id === 'study');
    const videoItem = studyGroup?.items.find((item) => item.id === 'videos');
    expect(videoItem?.label).toBe('Video Lessons');
  });

  it('activates route for /videos and subpaths', () => {
    expect(isRouteActive('/videos', '/videos')).toBe(true);
    expect(isRouteActive('/videos?category=listening', '/videos')).toBe(true);
    expect(isRouteActive('/videos/vid-01', '/videos')).toBe(true);
  });

  it('routes authenticated users to /dashboard on first bottom tab and prioritizes roadmap + practice', () => {
    const guestTabs = getBottomTabs('vi', false);
    expect(guestTabs.map((t) => [t.id, t.path])).toEqual([
      ['home', '/'],
      ['learning-path', '/learning-path'],
      ['practice', '/practice'],
      ['mock-tests', '/mock-tests'],
      ['more', undefined],
    ]);

    const authTabs = getBottomTabs('vi', true);
    expect(authTabs[0].path).toBe('/dashboard');
    expect(authTabs[0].label).toBe('T\u1ed5ng quan');
  });

  it('activates exactly one bottom tab per route including dictation and overflow pages', () => {
    expect(getActiveBottomTabId('/')).toBe('home');
    expect(getActiveBottomTabId('/dashboard')).toBe('home');
    expect(getActiveBottomTabId('/learning-path')).toBe('learning-path');
    expect(getActiveBottomTabId('/practice/dictation')).toBe('practice');
    expect(getActiveBottomTabId('/practice/vocabulary')).toBe('practice');
    expect(getActiveBottomTabId('/games')).toBe('practice');
    expect(getActiveBottomTabId('/mock-tests')).toBe('mock-tests');
    expect(getActiveBottomTabId('/practice/mock-tests/test-1/part/5/question/101')).toBe('mock-tests');
    expect(getActiveBottomTabId('/community')).toBe('more');
    expect(getActiveBottomTabId('/statistics')).toBe('more');
    expect(getActiveBottomTabId('/vip')).toBe('more');
    expect(getActiveBottomTabId('/payment')).toBe('more');
  });
});
