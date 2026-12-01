// @ts-nocheck
import { describe, expect, it } from 'vitest';

function collectSourceFiles(fs: any, path: any, dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(fs, path, full, out);
    } else if (/\.(tsx?|css)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Border-Radius Standardization Guard', () => {
  it('eliminates rounded-3xl and rounded-2xl across User App and Admin Panel', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const proc = await import('node:process');
    const srcDir = path.resolve(proc.cwd(), 'src');
    const files = collectSourceFiles(fs, path, srcDir);
    const violations: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const lines = content.split(/\r?\n/);
      lines.forEach((line: string, idx: number) => {
        if (/(?:[a-z]+:)?rounded-(?:[trblxy]+-)?(?:3xl|2xl)\b/.test(line)) {
          violations.push(`${path.relative(srcDir, file)}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('keeps rounded-full only on approved circular elements (avatars, switches, dots/progress, audio play/mobile support, path nodes)', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const proc = await import('node:process');
    const srcDir = path.resolve(proc.cwd(), 'src');

    const disallowedButtonOrTabFiles = [
      'components/ui/Tabs.tsx',
      'components/Sidebar.tsx',
      'components/HeaderMusicControl.tsx',
      'components/TopBar.tsx',
    ];
    for (const rel of disallowedButtonOrTabFiles) {
      const content = fs.readFileSync(path.join(srcDir, rel), 'utf8');
      const lines = content.split(/\r?\n/);
      lines.forEach((line: string, idx: number) => {
        if (line.includes('rounded-full')) {
          const isDotOrEqualizer =
            /w-(?:1|1\.5|2|2\.5|3|3\.5)\s+h-(?:1|1\.5|2|2\.5|3|3\.5)|w-\[3px\]/.test(line);
          expect(
            isDotOrEqualizer,
            `${rel}:${idx + 1} unexpected rounded-full: ${line.trim()}`
          ).toBe(true);
        }
      });
    }

    const floatingChat = fs.readFileSync(path.join(srcDir, 'components/FloatingChatButton.tsx'), 'utf8');
    expect(floatingChat).toContain('rounded-full md:rounded-lg');

    const customAudio = fs.readFileSync(path.join(srcDir, 'components/common/CustomAudioPlayer.tsx'), 'utf8');
    expect(customAudio).toContain('w-9 h-9 sm:w-10 sm:h-10 rounded-full');
  });
});