export interface CatalogTest {
  test_type: string;
  total_questions: number;
  parts?: number[];
  sections?: string[];
}

export function matchesMockCategory(test: CatalogTest, category: string): boolean {
  const parts = (test.parts || []).filter((part) => part >= 1 && part <= 7);
  const speakingWriting = ['sw_speaking', 'sw_writing'].includes(test.test_type);
  const listening = parts.some((part) => part <= 4);
  const reading = parts.some((part) => part >= 5);
  switch (category) {
    case 'full_test':
      return test.test_type === 'lr_full' && test.total_questions === 200;
    case 'listening':
      return !speakingWriting && listening && !reading;
    case 'reading':
      return !speakingWriting && reading && !listening;
    case 'part':
      return !speakingWriting && parts.length > 0;
    case 'sw':
      return speakingWriting;
    default:
      return true;
  }
}
