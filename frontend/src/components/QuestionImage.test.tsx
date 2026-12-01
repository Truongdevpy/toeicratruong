// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { QuestionImage, preloadQuestionImage } from './QuestionImage';

afterEach(cleanup);

describe('QuestionImage component & image caching', () => {
  it('renders local image paths directly without proxying', () => {
    const { container } = render(<QuestionImage src="/media/test.png" part={1} questionNumber={1} />);
    const img = container.querySelector('img');
    expect(img).toBeTruthy();
    expect(img?.getAttribute('src')).toBe('/media/test.png');
  });

  it('proxies remote HTTP/HTTPS images through backend media proxy', () => {
    const remoteUrl = 'https://odlnhfaygiotcyehuysw.supabase.co/mock-test-media/q65.png';
    const { container } = render(<QuestionImage src={remoteUrl} part={3} questionNumber={65} />);
    const img = container.querySelector('img');
    expect(img).toBeTruthy();
    expect(img?.getAttribute('src')).toBe(`/api/media/proxy?url=${encodeURIComponent(remoteUrl)}`);
  });

  it('falls back to raw remote source if media proxy triggers an error', () => {
    const remoteUrl = 'https://example.com/question.jpg';
    const { container } = render(<QuestionImage src={remoteUrl} part={1} questionNumber={5} />);
    const img = container.querySelector('img')!;
    expect(img.getAttribute('src')).toBe(`/api/media/proxy?url=${encodeURIComponent(remoteUrl)}`);

    // Trigger error on proxy URL -> should fallback to original URL
    fireEvent.error(img);
    expect(container.querySelector('img')?.getAttribute('src')).toBe(remoteUrl);
  });

  it('remembers loaded images in cache so re-renders do not show loading spinner', () => {
    const testSrc = '/media/cache/images/coupon_q65.webp';
    const { container, rerender } = render(<QuestionImage src={testSrc} part={3} questionNumber={65} />);
    const img = container.querySelector('img')!;
    
    // Simulate image loaded
    fireEvent.load(img);

    // Re-render for question 66 (sharing same graphic)
    rerender(<QuestionImage src={testSrc} part={3} questionNumber={66} />);
    // Loading skeleton should not be visible because it was remembered in loadedImageCache
    expect(screen.queryByText('Đang tải hình ảnh...')).toBeNull();
  });

  it('supports preloadQuestionImage without throwing', () => {
    expect(() => {
      preloadQuestionImage('https://odlnhfaygiotcyehuysw.supabase.co/mock-test-media/next_q.png');
      preloadQuestionImage('/media/next_q.jpg');
      preloadQuestionImage(null);
    }).not.toThrow();
  });

  it('applies smartEdgeCrop styling for Part 1 questions to eliminate border scan artifacts', () => {
    const { container } = render(<QuestionImage src="/media/test_p1.png" part={1} questionNumber={2} smartEdgeCrop={true} />);
    const img = container.querySelector('img')!;
    expect(img.className).toContain('scale-[1.02]');
  });

  it('opens zoom lightbox on image click or zoom button and closes on Escape', () => {
    const { container } = render(<QuestionImage src="/media/part1_sample.png" part={1} questionNumber={3} allowZoom={true} />);
    const img = container.querySelector('img')!;
    fireEvent.load(img);

    const zoomBtn = screen.getByRole('button', { name: 'Phóng to hình ảnh' });
    expect(zoomBtn.className).toContain('opacity-90');

    // Click image directly to open zoom modal
    fireEvent.click(img);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeTruthy();
    expect(dialog.getAttribute('aria-modal')).toBe('true');

    // Escape key closes lightbox
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
