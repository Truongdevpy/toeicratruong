import { describe, expect, it } from 'vitest';
import { matchesStudyId, publicStudyId, publicStudyPath } from './publicStudyId';

describe('public study links', () => {
  it('rewrites the original mock-test link without changing its selected part', () => {
    const oldId = 'dau_crack-toeic-vol-3-test-04';
    const alias = 'bai-a221dad2082db233';
    expect(publicStudyId(oldId)).toBe(alias);
    expect(publicStudyPath(`/mock-tests?test=${oldId}&mode=parts&parts=1`))
      .toBe(`/mock-tests?test=${alias}&mode=parts&parts=1`);
    expect(publicStudyPath(`/mock-tests/${oldId}?mode=full#start`))
      .toBe(`/mock-tests/${alias}?mode=full#start`);
    expect(matchesStudyId(oldId, alias)).toBe(true);
  });

  it.each(['/practice/mock-tests', '/mock-tests'])('keeps the part and question in old links under %s', (catalog) => {
    const rawId = 'dau_crack-toeic-vol-3-test-04';
    const result = publicStudyPath(`${catalog}/${rawId}/part/5/question/102/?test_id=${rawId}#start`);
    expect(result).toBe(`${catalog}/${publicStudyId(rawId)}/part/5/question/102/?test_id=${publicStudyId(rawId)}#start`);
    expect(publicStudyPath(result)).toBe(result);
  });

  it.each([
    ['/practice/writing', 'test', 'dau_wr_sw-t04'],
    ['/practice/speaking', 'test', 'study4_sp_04'],
    ['/practice/speaking', 'lesson', 'dauenglish-lesson-4'],
    ['/practice/dictation', 'set', 'study4_200_part2'],
    ['/practice/listening', 'qid', 'study4_200_q12'],
    ['/practice/reading', 'qid', 'tooich-part7-30'],
  ])('masks the identifier on %s and keeps question position', (route, field, id) => {
    const publicPath = publicStudyPath(`${route}?${field}=${id}&q=2`);
    expect(publicPath).toBe(`${route}?${field}=${publicStudyId(id)}&q=2`);
    expect(publicPath).not.toContain(id);
    expect(publicStudyPath(publicPath)).toBe(publicPath);
  });
});
