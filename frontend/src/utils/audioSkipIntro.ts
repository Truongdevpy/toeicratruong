export interface SkipIntroOptions {
  part: number | string;
  audioUrl?: string;
  duration?: number;
  questionNumber?: number;
  skipIntroSecondsPart2?: number;
  skipIntroSecondsPart4?: number;
  introDurationSeconds?: number;
}

/**
 * Calculates how many seconds of intro to skip.
 * Returns 0 if the audio is already physically trimmed on disk (e.g. dictation_trimmed).
 *
 * Calibrated against authentic ETS TOEIC audio across all test sets:
 * - Part 1: ~5.0s ("Number X. Look at the picture marked number X in your test book." ends at ~4.84s; Option A starts at ~6.29s)
 * - Part 2: ~1.2s ("Number X." ends at ~1.07s - 1.10s; silence 1.07s - 1.85s; question sentence starts at ~1.85s)
 *           (Using 1.2s avoids clipping the "-ven" / tail of the number, whereas 1.0s leaves remnants of the number)
 * - Part 3: ~5.0s ("Questions X through Y refer to the following conversation." ends at ~4.65s - 4.72s; dialogue starts at ~5.58s)
 * - Part 4: ~5.5s ("Questions X through Y refer to the following [talk/announcement/message]..." ends at ~5.28s - 5.52s;
 *           cutting at 5.0s still has 0.3s - 0.5s of intro speech; 5.5s lands cleanly before talk starts at ~5.8s - 6.4s)
 */
export function calculateSkipIntroSeconds(options: SkipIntroOptions): number {
  const { part, audioUrl, duration = 0, questionNumber: _questionNumber, skipIntroSecondsPart2, skipIntroSecondsPart4, introDurationSeconds } = options;

  // If already trimmed on disk, no intro remaining in the file
  if (audioUrl && (audioUrl.includes('dictation_trimmed') || audioUrl.includes('/api/media/asset/trimmed/'))) {
    return 0;
  }

  // If dynamic intro duration is provided in audio/question metadata
  if (typeof introDurationSeconds === 'number' && introDurationSeconds >= 0) {
    if (duration > 0 && duration <= introDurationSeconds + 1.0) {
      return Math.max(0, Math.floor((duration - 0.5) * 10) / 10);
    }
    return introDurationSeconds;
  }

  const partNum = typeof part === 'number'
    ? part
    : (parseInt(String(part || '').replace(/\D+/g, ''), 10) || 1);

  let skip = 2.0;

  if (partNum === 1) {
    // Instructions 'Number X. Look at the picture marked number X in your test book.' lasts ~4.84s.
    // Option A starts at ~6.29s, so skipping 5.0s cleanly lands in the silence gap.
    skip = 5.0;
  } else if (partNum === 2) {
    // "Number X." lasts ~1.07s - 1.10s across all questions (Q7 - Q31).
    // Question speech begins at ~1.83s - 1.91s.
    // 1.2s lands cleanly in the silence gap (1.07s - 1.85s) without leaving any number sound.
    if (typeof skipIntroSecondsPart2 === 'number') {
      skip = Math.min(2.5, Math.max(0.5, skipIntroSecondsPart2));
    } else {
      skip = 1.2;
    }
  } else if (partNum === 3) {
    // "Questions X through Y refer to the following conversation." lasts ~4.65s - 4.72s.
    // Speech begins at ~5.58s. Skipping 5.0s cleanly lands right at dialogue start.
    skip = 5.0;
  } else if (partNum === 4) {
    // "Questions X through Y refer to the following [talk/announcement/message]..." lasts ~5.28s - 5.52s.
    // Speech begins at ~5.80s - 6.41s. Skipping 5.5s cleanly finishes the intro before speech starts.
    if (typeof skipIntroSecondsPart4 === 'number') {
      skip = Math.min(8.0, Math.max(3.0, skipIntroSecondsPart4));
    } else {
      skip = 5.5;
    }
  }

  // Safety: never skip beyond audio duration if duration is known
  if (duration > 0 && duration <= skip + 1.0) {
    return Math.max(0, Math.floor((duration - 0.5) * 10) / 10);
  }

  return skip;
}
