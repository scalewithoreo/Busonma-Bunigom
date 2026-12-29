import { defineConfig, loadEnv, Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

function coupleMetadataPlugin(coupleKey: 'miracle-malvin' | 'busonma-bunigom' | 'uche-ifeanyi', productionOrigin: string): Plugin {
  return {
    name: 'couple-metadata-transform',
    transformIndexHtml(html) {
      if (coupleKey === 'miracle-malvin') return html;

      const isUche = coupleKey === 'uche-ifeanyi';
      const ogImage = isUche
        ? `${productionOrigin}/assets/uche-ifeanyi/og-hero.jpg?v=1`
        : `${productionOrigin}/assets/busonma-bunigom/og-hero.jpg?v=2052`;
      const favicon = isUche
        ? `/assets/uche-ifeanyi/logo-ui.svg?v=1`
        : `/assets/busonma-bunigom/logo-transparent-gold.png?v=2052`;
      const title = isUche
        ? 'Uche &amp; Ifeanyi — Wedding Celebration (#U&amp;Iforever)'
        : 'Busonma &amp; Bunigom — Wedding Celebration';
      const siteName = isUche ? 'Uche &amp; Ifeanyi Wedding' : 'Busonma &amp; Bunigom Wedding';
      const description = isUche
        ? 'The Wedding Celebration of Uchenna Onyema &amp; Ifeanyi Olie-Silas — Saturday, March 20, 2027 in Lagos, Nigeria.'
        : 'The Wedding Celebration of Chimbusonma &amp; Chukwuebunigom — Saturday, March 27, 2027 at 1:00 PM. Admiralty Conference Centre, Naval Dockyard Limited, Victoria Island, Lagos, Nigeria.';

      return html
        .replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`)
        .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, `<meta name="description" content="${description}" />`)
        .replace(/<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image" content="${ogImage}" />`)
        .replace(/<meta\s+property="og:image:secure_url"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image:secure_url" content="${ogImage}" />`)
        .replace(/<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image:alt" content="${title}" />`)
        .replace(/<meta\s+itemprop="image"\s+content="[^"]*"\s*\/?>/i, `<meta itemprop="image" content="${ogImage}" />`)
        .replace(/<link\s+itemprop="thumbnailUrl"\s+href="[^"]*"\s*\/?>/i, `<link itemprop="thumbnailUrl" href="${ogImage}" />`)
        .replace(/<link\s+rel="image_src"\s+href="[^"]*"\s*\/?>/i, `<link rel="image_src" href="${ogImage}" />`)
        .replace(/<link\s+rel="icon"[^>]*>/i, `<link rel="icon" href="${favicon}" />`)
        .replace(/<link\s+rel="apple-touch-icon"[^>]*>/i, `<link rel="apple-touch-icon" href="${favicon}" />`)
        .replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:url" content="${productionOrigin}/" />`)
        .replace(/<meta\s+property="og:site_name"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:site_name" content="${siteName}" />`)
        .replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:title" content="${title}" />`)
        .replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:description" content="${description}" />`)
        .replace(/<meta\s+name="twitter:url"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:url" content="${productionOrigin}/" />`)
        .replace(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:title" content="${title}" />`)
        .replace(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:description" content="${description}" />`)
        .replace(/<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:image" content="${ogImage}" />`)
        .replace(/<meta\s+name="twitter:image:alt"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:image:alt" content="${title}" />`);
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const coupleEnv = (process.env.VITE_DEFAULT_COUPLE || env.VITE_DEFAULT_COUPLE || '').toLowerCase();
  const repoSlug = (process.env.VERCEL_GIT_REPO_SLUG || '').toLowerCase();
  const vercelProdUrl = (process.env.VERCEL_PROJECT_PRODUCTION_URL || '').toLowerCase();
  const vercelUrl = (process.env.VERCEL_URL || '').toLowerCase();

  const isUche =
    coupleEnv === 'uche-ifeanyi' ||
    repoSlug.includes('uche') ||
    repoSlug.includes('ifeanyi') ||
    vercelProdUrl.includes('uche') ||
    vercelUrl.includes('uche');

  const isBusonma =
    !isUche &&
    (coupleEnv === 'busonma-bunigom' ||
      repoSlug.includes('busonma') ||
      vercelProdUrl.includes('busonma') ||
      vercelUrl.includes('busonma'));

  const coupleKey = isUche ? 'uche-ifeanyi' : isBusonma ? 'busonma-bunigom' : 'miracle-malvin';

  const productionOrigin = isUche
    ? (vercelProdUrl ? `https://${vercelProdUrl}` : 'https://uche-ifeanyi.vercel.app')
    : isBusonma
      ? (vercelProdUrl ? `https://${vercelProdUrl}` : 'https://busonma-bunigom.vercel.app')
      : 'https://miracle-malvin.vercel.app';

  return {
    plugins: [react(), coupleMetadataPlugin(coupleKey, productionOrigin)],
    build: {
      rollupOptions: {
        input: {
          main: resolve(__dirname, 'index.html'),
          fullCelebration: resolve(__dirname, 'main.html'),
        },
      },
    },
    server: {
      port: 3010,
      host: true,
      watch: {
        usePolling: true,
        interval: 1000,
      },
    },
  };
})
