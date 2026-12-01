import { createHash } from 'node:crypto';
import { extname } from 'node:path';
import type { Plugin } from 'vite';

type GamePhoto = {
  id: string;
  image_url: string;
  options: string[];
  correct_answer: string;
  sentence: string;
};

function photoUrl(path: string): string {
  const id = createHash('sha256').update(path).digest('hex').slice(0, 32);
  return `/api/media/asset/photo/${id}${extname(path).toLowerCase()}`;
}

export function publicPhotoData(): Plugin {
  return {
    name: 'toeic-public-photo-data',
    enforce: 'pre',
    transform(json, id) {
      if (id.endsWith('/src/data/gamePhotoBank.json')) {
        const bank: GamePhoto[] = JSON.parse(json);
        return JSON.stringify(bank.map(({ id, image_url, options, correct_answer, sentence }) =>
          ({ id, image_url: photoUrl(image_url), options, correct_answer, sentence })));
      }
      if (id.endsWith('/src/data/samplePhotoPaths.json')) {
        const photos: Record<string, string> = JSON.parse(json);
        return JSON.stringify(Object.fromEntries(Object.entries(photos).map(([key, path]) => [key, photoUrl(path)])));
      }
    },
  };
}
