const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function validateAvatarFile(file: File): void {
  if (!ALLOWED_AVATAR_TYPES.has(file.type)) {
    throw new Error('Ảnh đại diện phải là PNG, JPG hoặc WEBP.');
  }
  if (file.size > MAX_AVATAR_BYTES) {
    throw new Error('Ảnh đại diện phải nhỏ hơn 2MB.');
  }
}
