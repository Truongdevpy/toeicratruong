// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { calculateSkipIntroSeconds } from './audioSkipIntro';

describe('calculateSkipIntroSeconds', () => {
  it('does not skip the introduction twice for a trimmed study asset alias', () => {
    expect(calculateSkipIntroSeconds({ part: 3, audioUrl: '/api/media/asset/trimmed/sample.mp3' })).toBe(0);
  });
  it('returns 0 when audio file was already trimmed on disk (dictation_trimmed)', () => {
    const result = calculateSkipIntroSeconds({
      part: 1,
      audioUrl: '/dautoeic_media/dictation_trimmed/Test_1/audio/part_1/001.mp3',
      duration: 18.2,
    });
    expect(result).toBe(0);
  });

  it('calculates full Part 1 intro (~5.0s) to cleanly skip instructions', () => {
    expect(calculateSkipIntroSeconds({
      part: 1,
      audioUrl: '/dautoeic_media/media_files/audio/preview-1790152973023.mp3',
      duration: 21.0,
    })).toBe(5.0);

    expect(calculateSkipIntroSeconds({
      part: 1,
      audioUrl: '/dautoeic_media/media_files/audio/preview-1790152973023.mp3',
      duration: 0,
    })).toBe(5.0);
  });

  it('calibrates Part 2 intro across all questions (Q7-Q31) to 1.2s without clipping question audio', () => {
    expect(calculateSkipIntroSeconds({
      part: 2,
      questionNumber: 7,
      duration: 19.0,
    })).toBe(1.2);

    expect(calculateSkipIntroSeconds({
      part: 2,
      questionNumber: 11,
      duration: 19.0,
    })).toBe(1.2);

    expect(calculateSkipIntroSeconds({
      part: 2,
      questionNumber: 25,
      duration: 19.0,
    })).toBe(1.2);
  });

  it('honors explicit user customized Part 2 intro seconds within safe limits [0.5, 2.5]', () => {
    expect(calculateSkipIntroSeconds({ part: 2, skipIntroSecondsPart2: 0.8 })).toBe(0.8);
    expect(calculateSkipIntroSeconds({ part: 2, skipIntroSecondsPart2: 2.8 })).toBe(2.5);
    expect(calculateSkipIntroSeconds({ part: 2, skipIntroSecondsPart2: 0.2 })).toBe(0.5);
    expect(calculateSkipIntroSeconds({ part: 2, questionNumber: 15, skipIntroSecondsPart2: 0.9 })).toBe(0.9);
  });

  it('calculates Part 3 intro (~5.0s) to cleanly skip "refer to the following conversation"', () => {
    expect(calculateSkipIntroSeconds({ part: 3, duration: 75.0 })).toBe(5.0);
  });

  it('calculates Part 4 intro (~5.5s) to cleanly skip "refer to the following talk/announcement" without leaving intro remnants', () => {
    expect(calculateSkipIntroSeconds({ part: 4, duration: 80.0 })).toBe(5.5);
    expect(calculateSkipIntroSeconds({ part: 4, duration: 80.0, skipIntroSecondsPart4: 6.0 })).toBe(6.0);
  });

  it('handles string parts such as "part1", "part4", "Part 2" correctly', () => {
    expect(calculateSkipIntroSeconds({ part: 'part1', duration: 25.0 })).toBe(5.0);
    expect(calculateSkipIntroSeconds({ part: 'part2', duration: 20.0 })).toBe(1.2);
    expect(calculateSkipIntroSeconds({ part: 'Part 3', duration: 60.0 })).toBe(5.0);
    expect(calculateSkipIntroSeconds({ part: 'part4', duration: 70.0 })).toBe(5.5);
  });

  it('provides safe fallback for unspecified parts', () => {
    expect(calculateSkipIntroSeconds({ part: 99, duration: 10.0 })).toBe(2.0);
  });

  it('safely scales skip amount down if total audio duration is shorter than standard intro', () => {
    expect(calculateSkipIntroSeconds({ part: 1, duration: 4.0 })).toBe(3.5);
  });

  it('uses dynamic introDurationSeconds from metadata if provided', () => {
    expect(calculateSkipIntroSeconds({ part: 3, duration: 45.0, introDurationSeconds: 7.2 })).toBe(7.2);
    expect(calculateSkipIntroSeconds({ part: 4, duration: 8.0, introDurationSeconds: 9.0 })).toBe(7.5);
  });
});
