// @ts-nocheck
// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import confetti from 'canvas-confetti';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Modal } from '../components/ui/Modal';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { FloatingXpBurst } from '../components/ui/FloatingXpBurst';
import { TopBar } from '../components/TopBar';
import { BottomTabBar } from '../components/BottomTabBar';
import { SettingsProvider } from '../context/SettingsContext';
import { ACADEMIC_CONFETTI_COLORS, triggerAcademicConfetti } from './microCelebration';

vi.mock('canvas-confetti', () => ({ default: vi.fn() }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, full_name: 'Tester', is_vip: false, role: 'student' },
    profile: { streak_days: 3, coins: 120 },
    unreadNotifications: 0,
  }),
}));

describe('Surface Elevation, Specular Borders & Micro-Interactions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.documentElement.removeAttribute('data-motion');
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
    document.documentElement.removeAttribute('data-motion');
  });

  it('defines elevation, dark specular borders, tactile press, surfaceEnter, and prefers-reduced-motion in index.css', async () => {
    const nodeFs = await import('node:fs');
    const path = await import('node:path');
    const proc = await import('node:process');
    const css = nodeFs.readFileSync(path.resolve(proc.cwd(), 'src/index.css'), 'utf8');

    expect(css).toContain('0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 12px rgba(15, 23, 42, 0.03)');
    expect(css).toContain('inset 0 1px 0 0 rgba(255, 255, 255, 0.06)');
    expect(css).toContain('transform: translateY(-2px);');
    expect(css).toContain('border-color: #c7d2fe;');
    expect(css).toContain('transform: scale(0.98);');
    expect(css).toContain('inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 1px 2px rgba(30, 58, 138, 0.3)');
    expect(css).toContain('@keyframes surfaceEnter');
    expect(css).toContain('180ms');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('transform: none !important;');
  });

  it('applies frosted glass to sticky TopBar and BottomTabBar', () => {
    render(
      <SettingsProvider>
        <TopBar onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
        <BottomTabBar currentPath="/" onNavigate={vi.fn()} onOpenAuth={vi.fn()} onOpenMoreDrawer={vi.fn()} />
      </SettingsProvider>
    );

    const header = document.querySelector('header');
    const nav = document.querySelector('nav');
    expect(header?.className).toContain('bg-[#FAF9F5]/80');
    expect(header?.className).toContain('dark:bg-[#0B1120]/80');
    expect(header?.className).toContain('backdrop-blur-md');
    expect(nav?.className).toContain('bg-[#FAF9F5]/80');
    expect(nav?.className).toContain('dark:bg-[#0B1120]/80');
    expect(nav?.className).toContain('backdrop-blur-md');
  });

  it('applies primary specular bevel, tactile feedback, interactive card lift, and modal entrance animation', () => {
    render(
      <>
        <Button variant="primary">Luu ngay</Button>
        <Card hoverable data-testid="elevated-card">Card content</Card>
        <Modal isOpen={true} onClose={vi.fn()} title="Test Modal">Body</Modal>
      </>
    );

    const btn = screen.getByRole('button', { name: 'Luu ngay' });
    expect(btn.className).toContain('active:scale-[0.98]');
    expect(btn.className).toContain('btn-primary-elevated');

    const card = screen.getByTestId('elevated-card');
    expect(card.className).toContain('interactive-card');
    expect(card.className).toContain('hover:-translate-y-0.5');
    expect(card.className).toContain('hover:border-indigo-200');
    expect(card.className).toContain('dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]');

    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('animate-surface-enter');
  });

  it('renders a sliding indicator on SegmentedTabs that translates between active tabs', () => {
    const items = [
      { id: 'part5', label: 'Part 5' },
      { id: 'part6', label: 'Part 6' },
      { id: 'part7', label: 'Part 7' },
    ];

    const origWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
    const origLeft = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetLeft');
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, value: 120 });
    Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
      configurable: true,
      get() {
        const text = this.textContent || '';
        if (text.includes('Part 6')) return 130;
        if (text.includes('Part 7')) return 260;
        return 6;
      },
    });

    try {
      const Wrapper = () => {
        const [active, setActive] = React.useState('part5');
        return <SegmentedTabs items={items} activeId={active} onChange={setActive} />;
      };
      render(<Wrapper />);
      const indicator = screen.getByTestId('segmented-tab-indicator');
      expect(indicator.style.transform).toBe('translate3d(6px, 0, 0)');
      expect(indicator.style.width).toBe('120px');

      fireEvent.click(screen.getByRole('button', { name: 'Part 6' }));
      expect(screen.getByTestId('segmented-tab-indicator').style.transform).toBe('translate3d(130px, 0, 0)');
    } finally {
      if (origWidth) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', origWidth);
      if (origLeft) Object.defineProperty(HTMLElement.prototype, 'offsetLeft', origLeft);
    }
  });

  it('triggers subtle academic Indigo/Teal/Amber confetti and XP float while respecting reduced motion', () => {
    triggerAcademicConfetti({ particleCount: 30 });
    expect(confetti).toHaveBeenCalledWith(
      expect.objectContaining({
        colors: ACADEMIC_CONFETTI_COLORS,
        disableForReducedMotion: true,
      })
    );

    const { rerender } = render(<FloatingXpBurst triggerKey={1} label="+10 XP" />);
    expect(screen.getByTestId('floating-xp-burst').textContent).toContain('+10 XP');

    vi.clearAllMocks();
    document.documentElement.setAttribute('data-motion', 'reduced');
    triggerAcademicConfetti({ particleCount: 30 });
    expect(confetti).not.toHaveBeenCalled();

    rerender(<FloatingXpBurst triggerKey={2} label="+10 XP" />);
    expect(screen.queryByTestId('floating-xp-burst')).toBeNull();
  });
});
