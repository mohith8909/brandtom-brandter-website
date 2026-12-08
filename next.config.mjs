import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

// GODADDY_NODE=1 builds a self-contained Node.js server (.next/standalone/server.js)
// for GoDaddy cPanel "Setup Node.js App" hosting. Normal builds (Vercel) are unaffected.
// Run it with: node scripts/package-godaddy-node.mjs
const godaddyNode = process.env.GODADDY_NODE === '1';

const dev = process.env.NODE_ENV === 'development';

// What a page may load. Scripts, styles and fonts come from the site itself (the inline
// ones are Next.js's own start-up code and the structured data); news thumbnails come from
// the publishers' sites; the Contact page embeds Google Maps. Nothing may frame the site.
const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? ' ws: wss:' : ''}`,
    'frame-src https://www.google.com https://maps.google.com',
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(dev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
    { key: 'Content-Security-Policy', value: csp },
    { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()' },
    // HTTPS only, for a year (not for subdomains, in case any still run without it)
    ...(dev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }]),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // don't advertise the framework in every response
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'images.unsplash.com' }],
    // Shared hosting often cannot load the native image library (sharp), which would
    // break images; serve them as-is there instead.
    ...(godaddyNode && { unoptimized: true }),
  },
  ...(godaddyNode && { output: 'standalone' }),
  // This project sits inside another folder that has its own lockfile; pin the root here
  // so builds and the standalone output are traced from this project only.
  turbopack: { root: projectRoot },
  outputFileTracingRoot: projectRoot,
};

export default nextConfig;
