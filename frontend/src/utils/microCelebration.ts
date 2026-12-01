import confetti from 'canvas-confetti';
import { isReducedMotionPreferred, MotionMode } from './motionHelper';

export const ACADEMIC_CONFETTI_COLORS = ['#1E3A8A', '#0F766E', '#D97706'];

export function triggerAcademicConfetti(options: {
  particleCount?: number;
  spread?: number;
  origin?: { x?: number; y?: number };
} = {}) {
  if (typeof window === 'undefined') return;
  const motionMode = (document.documentElement.getAttribute('data-motion') as MotionMode) || 'full';
  if (isReducedMotionPreferred(motionMode)) return;

  try {
    confetti({
      particleCount: Math.min(options.particleCount ?? 36, 55),
      spread: options.spread ?? 55,
      origin: options.origin ?? { y: 0.65 },
      colors: ACADEMIC_CONFETTI_COLORS,
      ticks: 110,
      scalar: 0.85,
      disableForReducedMotion: true,
    });
  } catch {
    // No-op in headless/test environments
  }
}
