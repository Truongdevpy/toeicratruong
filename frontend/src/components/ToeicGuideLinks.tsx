import { guides } from '../utils/seoPages.ts';

export function ToeicGuideLinks() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h2 className="mb-4 text-xl font-bold">Hướng dẫn ôn TOEIC ra trường</h2>
      <ul className="grid gap-3 sm:grid-cols-3">
        {guides.map(guide => (
          <li key={guide.path} className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <a className="font-semibold text-[#1E3A8A] underline dark:text-blue-300" href={guide.path}>{guide.title}</a>
            <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{guide.description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
