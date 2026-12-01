import { getSiteSchema, publicPages, SITE_NAME, SITE_ORIGIN } from './seoPages';

export function applySeoMetadata(path: string, fallbackTitle = SITE_NAME): { indexable: boolean } {
  const origin = document.documentElement.dataset.siteOrigin || SITE_ORIGIN;
  const pagePath = path.split(/[?#]/, 1)[0].replace(/\/+$/, '').toLowerCase() || '/';
  const page = publicPages.find(item => item.path === pagePath);
  const title = page?.title ?? fallbackTitle;
  const description = page?.description ?? '';
  const canonical = page ? `${origin}${page.path}` : '';

  document.title = title;
  for (const [attribute, key, value] of [
    ['name', 'description', description],
    ['name', 'robots', page ? 'index,follow,max-image-preview:large' : 'noindex,follow'],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:url', canonical],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', description],
  ]) {
    const existing = document.head.querySelector(`meta[${attribute}="${key}"]`);
    if (!value) {
      existing?.remove();
      continue;
    }
    const element = existing ?? document.createElement('meta');
    element.setAttribute(attribute, key);
    element.setAttribute('content', value);
    if (!existing) document.head.appendChild(element);
  }

  const existingCanonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) {
    const link = existingCanonical ?? document.createElement('link');
    link.rel = 'canonical';
    link.href = canonical;
    if (!existingCanonical) document.head.appendChild(link);
  } else {
    existingCanonical?.remove();
  }

  const existingSchema = document.getElementById('seo-jsonld');
  if (page?.path === '/') {
    const schema = existingSchema ?? document.createElement('script');
    schema.id = 'seo-jsonld';
    schema.setAttribute('type', 'application/ld+json');
    schema.textContent = JSON.stringify(getSiteSchema(origin));
    if (!existingSchema) document.head.appendChild(schema);
  } else {
    existingSchema?.remove();
  }
  return { indexable: Boolean(page) };
}

export function isIndexablePath(path: string): boolean {
  const pagePath = path.split(/[?#]/, 1)[0].replace(/\/+$/, '').toLowerCase() || '/';
  return Boolean(publicPages.find(item => item.path === pagePath));
}
