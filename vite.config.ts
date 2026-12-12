import { readFile } from 'node:fs/promises';
import { createElement } from 'react';
import ReactMarkdown from 'react-markdown';
import { renderToStaticMarkup } from 'react-dom/server';
import remarkGfm from 'remark-gfm';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

function renderRulesMarkdown() {
  return {
    name: 'render-rules-markdown',
    transformIndexHtml: {
      order: 'pre' as const,
      async handler(html: string) {
        if (!html.includes('<!-- RULES_MARKDOWN -->')) {
          return html;
        }

        const markdown = await readFile(new URL('./reglas-burako.md', import.meta.url), 'utf8');
        const renderedMarkdown = renderToStaticMarkup(
          createElement(ReactMarkdown, { remarkPlugins: [remarkGfm], children: markdown }),
        );
        return html.replace('<!-- RULES_MARKDOWN -->', renderedMarkdown);
      },
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  base: command === 'build' || mode === 'production' ? '/burako/' : '/',
  build: {
    rollupOptions: {
      input: ['index.html', 'reglas/index.html'],
    },
  },
  plugins: [
    react(),
    renderRulesMarkdown(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: 'script',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Burako',
        short_name: 'Burako',
        description: 'Burako para jugar en casa, contra la computadora.',
        theme_color: '#f2f4ed',
        background_color: '#f2f4ed',
        display: 'standalone',
        start_url: '/burako/',
        scope: '/burako/',
        lang: 'es',
        icons: [
          {
            src: 'icons/pwa-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icons/pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
        navigateFallback: 'index.html',
        navigateFallbackAllowlist: [/^\/burako\/$/],
      },
    }),
  ],
  server: {
    host: '0.0.0.0',
  },
}));