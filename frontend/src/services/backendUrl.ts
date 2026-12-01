const backendOrigin = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function backendUrl(path: string): string {
  return `${backendOrigin}${path}`;
}

export function backendAssetUrl(url: string): string {
  return /^\/(?:api|media|avatars|dautoeic_media|data)\//.test(url) ? backendUrl(url) : url;
}
