import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SeoLandingPage } from './src/pages/SeoLandingPage.tsx';
import { ToeicGuideLinks } from './src/components/ToeicGuideLinks.tsx';
import { getSiteSchema, GUIDE_FAQS, guides, HOME_HEADING, HOME_INTRO, publicPages, SITE_NAME } from './src/utils/seoPages.ts';

function getPageSchema(origin: string, page: { path: string; title: string; description: string }) {
  const url = `${origin}${page.path}`;
  const graph: Record<string, unknown>[] = [{ '@type': 'WebPage', '@id': `${url}#webpage`, url, name: page.title, description: page.description, inLanguage: 'vi', isPartOf: { '@id': `${origin}/#website` } }];
  const faqs = GUIDE_FAQS[page.path as keyof typeof GUIDE_FAQS];
  if (faqs?.length) graph.push({ '@type': 'FAQPage', mainEntity: faqs.map(faq => ({ '@type': 'Question', name: faq.question, acceptedAnswer: { '@type': 'Answer', text: faq.answer } })) });
  return { '@context': 'https://schema.org', '@graph': graph };
}

export function writeSeoPages(dir: string, template: string, origin: string) {
  const output = resolve(dir, 'seo-pages');
  mkdirSync(output, { recursive: true });
  const headSlot = /<!--page-seo-->[\s\S]*?<!--\/page-seo-->/;
  const bodySlot = /<!--boot-content-->[\s\S]*?<!--\/boot-content-->/;
  if (!headSlot.test(template) || !bodySlot.test(template)) {
    throw new Error('Missing SEO placeholders in index.html.');
  }

  template = template.replace('<html lang="vi">', () => `<html lang="vi" data-site-origin="${origin}">`);
  const fallbackHead = renderToStaticMarkup(createElement(Fragment, null,
    createElement('title', null, SITE_NAME),
    createElement('meta', { name: 'robots', content: 'noindex,follow' }),
  ));
  writeFileSync(resolve(output, 'spa.html'), template.replace(headSlot, () => fallbackHead));

  for (const page of publicPages) {
    const url = `${origin}${page.path}`;
    const isHome = page.path === '/';
    const markup = renderToStaticMarkup(createElement(Fragment, null,
      createElement('title', null, page.title),
      createElement('meta', { name: 'description', content: page.description }),
      createElement('meta', { name: 'robots', content: 'index,follow,max-image-preview:large' }),
      createElement('link', { rel: 'canonical', href: url }),
      createElement('meta', { property: 'og:url', content: url }),
      createElement('meta', { property: 'og:title', content: page.title }),
      createElement('meta', { property: 'og:description', content: page.description }),
      createElement('meta', { name: 'twitter:title', content: page.title }),
      createElement('meta', { name: 'twitter:description', content: page.description }),
      createElement('script', {
        id: 'seo-jsonld', type: 'application/ld+json',
        dangerouslySetInnerHTML: { __html: JSON.stringify(isHome ? getSiteSchema(origin) : getPageSchema(origin, page)).replaceAll('<', '\\u003c') },
      }),
    ));
    const guide = guides.find(item => item.path === page.path);
    const content = isHome ? createElement('main', null,
      createElement('header', { className: 'mx-auto max-w-7xl px-4 pt-10 sm:px-6 lg:px-8' },
        createElement('h1', { className: 'text-3xl font-extrabold sm:text-5xl' }, HOME_HEADING),
        createElement('p', { className: 'mt-4 max-w-2xl leading-7' }, HOME_INTRO),
      ),
      createElement(ToeicGuideLinks),
    ) : guide ? createElement('main', null, createElement(SeoLandingPage, { path: guide.path })) : createElement('main', { className: 'mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8' },
      createElement('h1', { className: 'text-3xl font-extrabold' }, page.title),
      createElement('p', { className: 'mt-4 text-lg leading-8' }, page.description),
      createElement('a', { className: 'mt-6 inline-flex rounded-lg bg-[#1E3A8A] px-5 py-3 font-bold text-white', href: '/' }, 'Bắt đầu học TOEIC miễn phí'),
    );

    let html = template.replace(headSlot, () => markup);
    if (content) html = html.replace(bodySlot, () => renderToStaticMarkup(content));
    const target = isHome ? resolve(dir, 'index.html') : resolve(output, `${page.path.slice(1).replaceAll('/', '-')}.html`);
    writeFileSync(target, html);
  }
}
