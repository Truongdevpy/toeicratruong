/**
 * Cross-platform Audio Recording Helper for iOS Safari, Android Chrome, and Desktop
 */
export function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm';
  }
  const candidateTypes = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/aac',
    'audio/ogg'
  ];
  for (const candidate of candidateTypes) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return '';
}

export function createMediaRecorder(stream: MediaStream): MediaRecorder {
  const mimeType = getSupportedAudioMimeType();
  if (mimeType) {
    try {
      return new MediaRecorder(stream, { mimeType });
    } catch {
      // Fallback if browser throws on specific options
    }
  }
  return new MediaRecorder(stream);
}

export function createAudioBlob(chunks: BlobPart[]): Blob {
  const mimeType = getSupportedAudioMimeType() || 'audio/webm';
  return new Blob(chunks, { type: mimeType });
}
