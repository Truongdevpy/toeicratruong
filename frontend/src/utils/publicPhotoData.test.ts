import { expect, it } from 'vitest';
import bank from '../data/gamePhotoBank.json';
import samplePhotos from '../data/samplePhotoPaths.json';

it('publishes only photo aliases and game fields needed by the browser', () => {
  const alias = /^\/api\/media\/asset\/photo\/[a-f0-9]{32}\.(?:jpg|jpeg|png|webp|gif)$/;
  expect(bank.length).toBeGreaterThan(0);
  for (const photo of bank) {
    expect(photo.image_url).toMatch(alias);
    expect(photo).not.toHaveProperty('source');
    expect(photo.options['ABCD'.indexOf(photo.correct_answer)]).toBe(photo.sentence);
  }
  for (const url of Object.values(samplePhotos)) expect(url).toMatch(alias);
});
