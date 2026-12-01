import { describe, expect, it } from 'vitest';
import { validateAvatarFile } from './avatarUpload';

describe('readAvatarFile', () => {
  it('accepts supported image formats within the size limit', () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'avatar.png', { type: 'image/png' });
    expect(() => validateAvatarFile(file)).not.toThrow();
  });

  it('rejects unsupported formats and oversized files', () => {
    const badType = new File(['x'], 'avatar.gif', { type: 'image/gif' });
    expect(() => validateAvatarFile(badType)).toThrow('PNG, JPG hoặc WEBP');
    const oversized = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'avatar.jpg', { type: 'image/jpeg' });
    expect(() => validateAvatarFile(oversized)).toThrow('nhỏ hơn 2MB');
  });
});
