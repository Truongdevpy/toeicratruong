import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { publicPhotoData } from './publicPhotoData.ts'
import { writeSeoPages } from './seoBuild.ts'
import { SITE_ORIGIN } from './src/utils/seoPages.ts'

function productionChunk(id: string): string | undefined {
  const modulePath = id.split('\\').join('/');
  const packageName = modulePath.split('/node_modules/').pop();
  if (modulePath.includes('/node_modules/')) {
    if (/^(react|react-dom|react-is|scheduler)\//.test(packageName ?? '')) return 'react-vendor';
    if (/^(lucide|lucide-react|morphicons)\//.test(packageName ?? '')) return 'icons';
    if (/^(recharts|victory-vendor|d3-[^/]+)\//.test(packageName ?? '')) return 'charts';
    if (packageName?.startsWith('canvas-confetti/')) return 'vendor-confetti';
    return;
  }
  if (/\/src\/pages\/AdminPage\.tsx$/.test(modulePath)) return 'admin';
  if (/\/src\/(?:components\/Admin[^/]*\.tsx|hooks\/useAdminServerPagination\.ts|utils\/adminEventLabels\.ts)$/.test(modulePath)) {
    return 'admin-panels';
  }
  if (modulePath.includes('/src/components/charts/')) return 'charts';
  if (/\/src\/data\/game(?:PhotoBank|VocabExtended)\.json$/.test(modulePath)) return 'game-data';
}

function siteMetadata(value: string | undefined): Plugin {
  const site = new URL(value?.trim() || SITE_ORIGIN);
  if (site.protocol !== 'https:' || site.username || site.password || site.pathname !== '/' || site.search || site.hash) {
    throw new Error('VITE_PUBLIC_SITE_URL must be an HTTPS origin without a path, credentials or query.');
  }
  const setOrigin = (text: string) => text.replaceAll(SITE_ORIGIN, site.origin);
  return {
    name: 'toeic-site-metadata',
    apply: 'build',
    transformIndexHtml: setOrigin,
    writeBundle({ dir }) {
      if (!dir) throw new Error('Expected an output directory for site metadata.');
      for (const name of ['robots.txt', 'sitemap.xml']) {
        const file = resolve(dir, name);
        writeFileSync(file, setOrigin(readFileSync(file, 'utf8')));
      }
      writeSeoPages(dir, readFileSync(resolve(dir, 'index.html'), 'utf8'), site.origin);
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [publicPhotoData(), react(), tailwindcss(), siteMetadata(loadEnv(mode, process.cwd()).VITE_PUBLIC_SITE_URL)],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8001',
        changeOrigin: true,
      },
      '/media': {
        target: 'http://127.0.0.1:8001',
        changeOrigin: true,
      },
      '/dautoeic_media': {
        target: 'http://127.0.0.1:8001',
        changeOrigin: true,
      },
      '/data': {
        target: 'http://127.0.0.1:8001',
        changeOrigin: true,
      },
      '/avatars': {
        target: 'http://127.0.0.1:8001',
        changeOrigin: true,
      },
    },
  },
  build: {
    manifest: true,
    chunkSizeWarningLimit: 500,
    rollupOptions: {
      output: {
        codeSplitting: {
          // Vite 8's manualChunks compatibility layer also groups dependencies.
          // Keep shared app modules out of the privileged workspace chunks.
          includeDependenciesRecursively: false,
          groups: [{ name: productionChunk, debugName: 'production-assets' }],
        },
      },
    },
  },
}))
