export function validatePasswordComplexity(password: string, label = 'Mật khẩu'): string | null {
  if (password.length < 8) return `${label} cần ít nhất 8 ký tự.`;
  if (password.length > 128) return `${label} chỉ được tối đa 128 ký tự.`;
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
    return `${label} cần có chữ hoa, chữ thường và chữ số.`;
  }
  return null;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isMediaUrl(value: string): boolean {
  if (/^\/(?![/\\])/.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}
