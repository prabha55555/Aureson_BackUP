import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Puts the live site's address into the static social-share tags of index.html. Crawlers that do not run JavaScript
 * (WhatsApp, Facebook, Google) read only that file. With VITE_SITE_URL unset the tags stay relative, as before.
 */
function siteOrigin(siteUrl: string, supabaseUrl: string): Plugin {
  const origin = siteUrl.replace(/\/$/, '');
  let sb = ''; try { sb = supabaseUrl ? new URL(supabaseUrl).origin : ''; } catch { sb = ''; }
  return {
    name: 'aureson-site-origin',
    transformIndexHtml: (html) => {
      const out = html.replace(/__SITE_ORIGIN__/g, origin);
      // no Supabase address known: drop the two connection hints instead of leaving a placeholder
      return sb ? out.replace(/__SUPABASE_ORIGIN__/g, sb) : out.replace(/\s*<link rel="(preconnect|dns-prefetch)" href="__SUPABASE_ORIGIN__"[^>]*>/g, '');
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [react(), siteOrigin(env.VITE_SITE_URL || '', env.VITE_SUPABASE_URL || '')],
    build: {
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
            motion: ['framer-motion'],
            supabase: ['@supabase/supabase-js'],
          },
        },
      },
    },
  };
});
