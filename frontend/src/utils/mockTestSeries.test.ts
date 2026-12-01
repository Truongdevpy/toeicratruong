import { describe, expect, it } from 'vitest';
import { getMockSeries, getMockYear, getMockTestNumber } from './mockTestSeries';

describe('book series filters', () => {
  it('groups Crack volumes together and distinguishes other books', () => {
    expect(getMockSeries({ id: 'dau_crack-toeic-vol-4-test-05', title: 'Crack TOEIC 1 - Test 1' }).id).toBe('crack');
    for (const [title, id] of [['ETS TOEIC 2024 Test 1', 'ets'], ['Economy TOEIC Test 2', 'economy'], ['Max TOEIC 1 - Test 3', 'max'], ['Pass TOEIC Test 4', 'pass'], ['Sample TOEIC Test 5', 'sample'], ['TOEIC SW Writing Test 1', 'writing']]) {
      expect(getMockSeries({ id: 'source', title }).id).toBe(id);
    }
  });
  it('uses source test number when the display title is inconsistent', () => {
    expect(getMockTestNumber({ id: 'dau_crack-toeic-vol-4-test-05', title: 'Crack TOEIC 1 - Test 1' })).toBe('5');
    expect(getMockTestNumber({ id: 'study4_6852', title: 'ETS TOEIC 2024 Test 02' })).toBe('2');
    expect(getMockTestNumber({ id: 'source', title: 'Untitled' })).toBe('unknown');
  });
  it('does not invent publication years for undated books', () => {
    expect(getMockYear({ id: 'source', title: 'Crack TOEIC Vol 4 - Test 5' })).toBe('unknown');
    expect(getMockYear({ id: 'source', title: 'ETS TOEIC 2024 Test 1' })).toBe('2024');
  });
});
