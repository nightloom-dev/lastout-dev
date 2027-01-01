import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/** Where the site will live: said by hand in VITE_SITE_URL, or by the host that builds it. */
function siteOf(mode: string): string | undefined {
  const { VITE_SITE_URL } = loadEnv(mode, process.cwd(), 'VITE_')
  const { VERCEL_PROJECT_PRODUCTION_URL: vercel, NETLIFY, URL: netlify, CF_PAGES_URL } = process.env
  const site = VITE_SITE_URL || (vercel && `https://${vercel}`) || (NETLIFY && netlify) || CF_PAGES_URL
  return site ? site.replace(/\/+$/, '') : undefined
}

/** Chats and feeds only take the picture of a link by its full address. */
function linkPreview(site: string | undefined): Plugin {
  const meta = (property: string, content: string) => ({ tag: 'meta', attrs: { property, content }, injectTo: 'head' as const })
  return {
    name: 'link-preview',
    transformIndexHtml: () =>
      site
        ? [
            meta('og:url', `${site}/`),
            meta('og:image', `${site}/og.png`),
            meta('og:image:width', '1200'),
            meta('og:image:height', '630'),
            meta('og:image:alt', 'A dazzle-painted ship named LastOut. Copy a trader who can’t sell before you.'),
          ]
        : [],
  }
}

export default defineConfig(({ mode }) => ({
  // Relative asset URLs: the build works from any folder, not only from a domain root.
  base: './',
  plugins: [react(), linkPreview(siteOf(mode))],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
  },
}))
