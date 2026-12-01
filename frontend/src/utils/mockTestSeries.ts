export interface SeriesTest {
  id: string;
  title: string;
  collection_id?: string;
}

export function getMockSeries(test: SeriesTest) {
  const source = [test.id, test.collection_id, test.title].join(' ');
  const groups = [
    ['crack', /crack/i, 'Crack TOEIC'],
    ['economy', /economy/i, 'Economy TOEIC'],
    ['max', /\bmax\b|(?:^|_)max_/i, 'Max TOEIC'],
    ['pass', /\bpass\b|(?:^|_)pass_/i, 'Pass TOEIC'],
    ['ets', /\bets\b|(?:^|_)ets_/i, 'ETS'],
    ['sample', /sample/i, 'Sample TOEIC'],
    ['collection', /collection/i, 'TOEIC LR Collection'],
    ['speaking', /speaking/i, 'TOEIC Speaking'],
    ['writing', /writing/i, 'TOEIC Writing'],
  ] as const;
  const group = groups.find(([, pattern]) => pattern.test(source));
  return { id: group?.[0] || 'other', label: group?.[2] || 'Bộ đề khác' };
}

export function getMockYear(test: SeriesTest): string {
  // Do not use the API's fallback year: it is not a publication year.
  return [test.title, test.collection_id, test.id].join(' ').match(/(?:^|[^0-9])(20\d{2})(?!\d)/)?.[1] || 'unknown';
}

export function getMockTestNumber(test: SeriesTest): string {
  const match = test.id.match(/(?:^|[_-])test[_\s-]*0*(\d+)/i)
    || test.title.match(/\btest\s*#?\s*0*(\d+)/i);
  return match ? String(Number(match[1])) : 'unknown';
}
