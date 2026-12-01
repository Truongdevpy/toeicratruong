// Older API responses already have their question and passage text expanded.
export function expandPracticePayload(payload: any): any {
  if (!Array.isArray(payload.passage_texts)) return payload;
  const { passage_texts: texts, ...result } = payload;
  const resolveText = (value: string | number) => typeof value === 'number' ? texts[value] : value;
  const expand = (row: any) => {
    for (const field of ['passage_text', 'transcript']) {
      if (typeof row[field] === 'number') row[field] = resolveText(row[field]);
    }
    if (Array.isArray(row.passages)) row.passages = row.passages.map(resolveText);
    return row;
  };

  const questions = result.questions.map(expand);
  const passages = result.passages.map((passage: any) => ({
    ...expand(passage),
    questions: passage.questions.map((index: number) => questions[index]),
  }));
  return { ...result, questions, passages };
}
