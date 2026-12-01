import { soundEffects } from '../utils/soundEffects';

class SFXManager {
  play(type: 'correct' | 'incorrect' | 'click' | 'levelup') {
    if (type === 'correct') {
      soundEffects.playCorrectChime();
    } else if (type === 'incorrect') {
      soundEffects.playWrongThud();
    } else if (type === 'levelup') {
      soundEffects.playMilestoneArpeggio();
    } else {
      soundEffects.playClick();
    }
  }
}

export const sfx = new SFXManager();
