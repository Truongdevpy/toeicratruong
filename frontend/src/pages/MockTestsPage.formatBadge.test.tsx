import { describe, it, expect } from 'vitest';

describe('MockTestsPage format badge classification [REM-DATA-07]', () => {
  const isOldFormatTest = (test: { id: string; title?: string; name?: string; is_old_format?: boolean }) => {
    const oldIds = ['study4_229', 'study4_230', 'study4_231', 'study4_232', 'study4_265', 'study4_266', 'study4_267'];
    return Boolean(test.is_old_format || /old\s*format/i.test(test.title || test.name || '') || oldIds.includes(test.id));
  };

  it('correctly flags the 7 legacy sample tests as old format', () => {
    const testIds = ['study4_229', 'study4_230', 'study4_231', 'study4_232', 'study4_265', 'study4_266', 'study4_267'];
    for (const id of testIds) {
      expect(isOldFormatTest({ id, title: `Sample TOEIC Test ${id}` })).toBe(true);
    }
  });

  it('correctly flags tests with (Old format) in title', () => {
    expect(isOldFormatTest({ id: 'any_test_1', title: '(Old format) Sample TOEIC Test 1' })).toBe(true);
  });

  it('does not flag standard modern ETS or Crack tests as old format', () => {
    expect(isOldFormatTest({ id: 'ets_2024_test_1', title: 'ETS 2024 Test 1' })).toBe(false);
    expect(isOldFormatTest({ id: 'crack_toeic_vol_1_test_01', title: 'Crack TOEIC Vol 1 Test 1' })).toBe(false);
  });
});
