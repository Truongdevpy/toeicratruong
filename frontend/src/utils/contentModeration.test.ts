import { describe, it, expect } from 'vitest';
import { checkProfanity, removeAccents } from './contentModeration';

describe('contentModeration utility', () => {
  it('correctly strips Vietnamese accents', () => {
    expect(removeAccents('Địt mẹ mày thằng lồn')).toBe('Dit me may thang lon');
    expect(removeAccents('Buổi sáng tốt lành')).toBe('Buoi sang tot lanh');
  });

  it('allows safe educational community texts', () => {
    const cleanSamples = [
      'Hôm nay mình vừa luyện xong đề ETS 2024 Test 1',
      'Có bạn nào muốn học nhóm Part 5 mỗi tối không?',
      'Xin kinh nghiệm phân bổ thời gian làm bài reading',
      'Buổi sáng vui vẻ nhé cả nhà',
      'Buổi tối cùng học từ vựng nhé',
      'Từ này trong ngữ cảnh này có nghĩa là gì ạ?',
      'Please check the documentation and sheet',
      'I went to the beach yesterday to study',
      'Các bạn chú ý liên từ trong Part 5'
    ];

    for (const text of cleanSamples) {
      const res = checkProfanity(text);
      expect(res.isProfane).toBe(false);
      expect(res.matchedWord).toBeUndefined();
    }
  });

  it('flags vulgar and profane words accurately', () => {
    const profaneSamples = [
      'Bài thi như lồn',
      'Địt mẹ khó vãi',
      'Đm ad cập nhật chậm',
      'Vcl câu này lừa thế',
      'Đ*t mẹ mày',
      'Fuck this exam',
      'clgt câu này đáp án sai à',
      'Thằng ngu óc chó',
      'con đĩ chó đẻ',
      'bitch please',
      'bài như cặc',
      'đéo hiểu nổi',
      'd.m ông giáo',
      'f*ck you all',
      'dit me may',
      'đồ như cc',
      'thằng mặt lồn'
    ];

    for (const text of profaneSamples) {
      const res = checkProfanity(text);
      expect(res.isProfane, `Failed on: ${text}`).toBe(true);
      expect(res.matchedWord).toBeDefined();
      expect(res.warning).toContain('Nội dung chứa từ ngữ không phù hợp');
    }
  });

  it('handles null, undefined, empty strings safely', () => {
    expect(checkProfanity(null).isProfane).toBe(false);
    expect(checkProfanity(undefined).isProfane).toBe(false);
    expect(checkProfanity('').isProfane).toBe(false);
  });
});
