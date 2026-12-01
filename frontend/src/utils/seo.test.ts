// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { applySeoMetadata } from './seo';

describe('SEO metadata', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.title = '';
    delete document.documentElement.dataset.siteOrigin;
  });

  it('keeps a single canonical and the route-specific social metadata after navigation', () => {
    applySeoMetadata('/');
    expect(JSON.parse(document.getElementById('seo-jsonld')!.textContent!)['@graph'].map((entry: { '@type': string }) => entry['@type']))
      .toEqual(['EducationalOrganization', 'WebSite', 'WebApplication']);
    applySeoMetadata('/thi-thu-toeic-online/?source=facebook#part-1');

    expect(document.title).toContain('Thi thử TOEIC online');
    expect(document.querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://toeicratruong.top/thi-thu-toeic-online');
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('index,follow');
    expect(document.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe('https://toeicratruong.top/thi-thu-toeic-online');

    expect(document.getElementById('seo-jsonld')).toBeNull();
  });

  it('clears public metadata on private routes and restores it on back navigation', () => {
    document.documentElement.dataset.siteOrigin = 'https://example.com';
    applySeoMetadata('/');
    applySeoMetadata('/dashboard', 'Bảng điều khiển');

    expect(document.title).toBe('Bảng điều khiển');
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex,follow');
    expect(document.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.querySelector('meta[property="og:url"]')).toBeNull();
    expect(document.getElementById('seo-jsonld')).toBeNull();
    applySeoMetadata('/practice/dictation');
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://example.com/practice/dictation');
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index,follow,max-image-preview:large');
  });
});
