import type { Express, NextFunction, Request, Response } from 'express';
import {
  OG_IMAGE_PATH,
  applyRouteOverlay,
  buildCanonicalPath,
  buildLlmsTxt,
  buildStructuredDataGraph,
  getSitemapRoutes,
  resolveRouteFromLocation,
  resolveServerOrigin,
} from '../src/shared/seoRoutes';
import { getGa4Config, getIpExclusionStatus } from './analyticsBridge';
import { getPublicVisibilityPayload } from './visibilityEngine';

function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeJsonForHtmlScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function getOriginFromRequest(req: Request): string {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const forwardedHost = req.headers['x-forwarded-host'];
  const hostHeader = req.headers.host;

  return resolveServerOrigin({
    appUrl: process.env.APP_URL || process.env.VITE_APP_URL || null,
    forwardedProto: Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto,
    forwardedHost: Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost,
    hostHeader,
  });
}

export function injectRouteSeoIntoHtml(html: string, req: Request): string {
  const origin = getOriginFromRequest(req);
  const visibility = getPublicVisibilityPayload();
  const match = resolveRouteFromLocation({
    pathname: req.path || '/',
    search: req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '',
  });
  const route = applyRouteOverlay(match.entry, visibility);
  const canonicalPath = match.canonicalPath || buildCanonicalPath(route.key, match.weekNumber);
  const canonicalUrl = `${origin}${canonicalPath}`;
  const ogImageUrl = `${origin}${OG_IMAGE_PATH}`;

  const title = match.weekNumber ? `Week ${match.weekNumber} Studio | RangeCraft AU` : route.title;
  const description = route.description;
  const robotsContent = route.indexable
    ? 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'
    : 'noindex, nofollow';

  const gaConfig = getGa4Config();
  const exclusion = getIpExclusionStatus(req);
  const structuredData = buildStructuredDataGraph({
    origin,
    route,
    canonicalUrl,
    weekNumber: match.weekNumber,
    visibility,
  });

  const bootPayload = {
    canonicalOrigin: origin,
    analyticsBlocked: exclusion.isBlocked,
    measurementId: gaConfig.measurementId,
    clarityProjectId: gaConfig.clarityProjectId,
    hasServerSecret: gaConfig.hasServerSecret,
    visibility,
  };

  const bootScript = `
    <script id="rangecraft-boot">
      window.__RANGECRAFT_BOOT__ = ${escapeJsonForHtmlScript(bootPayload)};
      window.__RANGECRAFT_CANONICAL_ORIGIN__ = ${escapeJsonForHtmlScript(origin)};
      window['ga-disable-' + ${escapeJsonForHtmlScript(gaConfig.measurementId)}] = ${exclusion.isBlocked ? 'true' : 'false'};
      window['ga-disable-G-VBHXZT3CNY'] = ${exclusion.isBlocked ? 'true' : 'false'};
    </script>`;

  const headInjections = `
    <title>${escapeHtmlAttr(title)}</title>
    <meta name="description" content="${escapeHtmlAttr(description)}" />
    <meta name="keywords" content="${escapeHtmlAttr(route.keywords.join(', '))}" />
    <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
    <link rel="sitemap" type="application/xml" title="Sitemap" href="${escapeHtmlAttr(`${origin}/sitemap.xml`)}" />
    <link rel="alternate" type="text/plain" title="LLM Context" href="${escapeHtmlAttr(`${origin}/llms.txt`)}" />
    <meta name="robots" content="${escapeHtmlAttr(robotsContent)}" />
    <meta property="og:site_name" content="RangeCraft AU" />
    <meta property="og:locale" content="en_AU" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:title" content="${escapeHtmlAttr(title)}" />
    <meta property="og:description" content="${escapeHtmlAttr(description)}" />
    <meta property="og:image" content="${escapeHtmlAttr(ogImageUrl)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="RangeCraft AU — 52-Week Retail Promotional & Margin Planner" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta name="twitter:title" content="${escapeHtmlAttr(title)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(description)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(ogImageUrl)}" />
    <meta name="geo.region" content="AU-VIC" />
    <meta name="geo.placename" content="Melbourne" />
    <meta name="geo.position" content="-37.8136;144.9631" />
    <meta name="ICBM" content="-37.8136, 144.9631" />
    <script id="rangecraft-jsonld" type="application/ld+json">${escapeJsonForHtmlScript(structuredData)}</script>`;

  // Strip hardcoded static SEO tags from template head before injecting live route metadata
  let cleaned = html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta[^>]+name=["'](?:description|keywords|robots|geo\.[^"']+|ICBM|twitter:[^"']+)["'][^>]*>\s*/gi, '')
    .replace(/<meta[^>]+property=["']og:[^"']+["'][^>]*>\s*/gi, '')
    .replace(/<link[^>]+rel=["'](?:canonical|sitemap)["'][^>]*>\s*/gi, '')
    .replace(/<script[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');

  if (cleaned.includes('<!-- Google tag (gtag.js) -->')) {
    cleaned = cleaned.replace('<!-- Google tag (gtag.js) -->', `${bootScript}\n    <!-- Google tag (gtag.js) -->`);
  } else if (cleaned.includes('</head>')) {
    cleaned = cleaned.replace('</head>', `${bootScript}\n  </head>`);
  }

  if (cleaned.includes('</head>')) {
    cleaned = cleaned.replace('</head>', `${headInjections}\n  </head>`);
  }
  return cleaned;
}

export function registerDiscoveryAndRedirectRoutes(app: Express): void {
  // 0. Enforce HTTP-level X-Robots-Tag protection on private admin/internal routes
  app.use(['/admin', '/admin/*', '/activity-log'], (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    next();
  });

  // 1. Dynamic robots.txt
  app.get('/robots.txt', (req: Request, res: Response) => {
    const origin = getOriginFromRequest(req);
    const body = [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /admin/',
      'Disallow: /admin/messages',
      'Disallow: /admin/visibility',
      'Disallow: /activity-log',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
      `# AI / LLM Discovery Manifest: ${origin}/llms.txt`,
      `# Extended AI Context: ${origin}/llms-full.txt`,
    ].join('\n');

    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('text/plain; charset=utf-8').send(body + '\n');
  });

  // 2. Dynamic XML sitemap reflecting curated public, pricing, and key tool canonical routes with live overlays
  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const origin = getOriginFromRequest(req);
    const visibility = getPublicVisibilityPayload();
    const lastModDate = visibility.generatedAt?.slice(0, 10) || new Date().toISOString().slice(0, 10);

    const routeUrls = getSitemapRoutes(visibility).map((r) => ({
      loc: `${origin}${r.path}`,
      lastmod: lastModDate,
      changefreq: r.changefreq,
      priority: r.sitemapPriority,
    }));

    const urlNodes = routeUrls
      .map(
        (u) => `  <url>
    <loc>${escapeHtmlAttr(u.loc)}</loc>
    <lastmod>${escapeHtmlAttr(u.lastmod)}</lastmod>
    <changefreq>${escapeHtmlAttr(u.changefreq)}</changefreq>
    <priority>${escapeHtmlAttr(u.priority)}</priority>
  </url>`
      )
      .join('\n');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlNodes}
</urlset>
`;
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.type('application/xml; charset=utf-8').send(xml);
  });

  // 3. Machine-readable LLM discovery files (/llms.txt & /llms-full.txt) enriched with live AU demand
  app.get('/llms.txt', (req: Request, res: Response) => {
    const origin = getOriginFromRequest(req);
    const visibility = getPublicVisibilityPayload();
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.type('text/markdown; charset=utf-8').send(buildLlmsTxt(origin, false, visibility));
  });

  app.get('/llms-full.txt', (req: Request, res: Response) => {
    const origin = getOriginFromRequest(req);
    const visibility = getPublicVisibilityPayload();
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.type('text/markdown; charset=utf-8').send(buildLlmsTxt(origin, true, visibility));
  });

  // 4. Auto-redirect middleware for outdated slugs, aliases, uppercase paths, or trailing slashes
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const reqPath = req.path || '/';

    // Skip API calls, asset files, Vite internals, and discovery files
    if (
      reqPath.startsWith('/api/') ||
      reqPath.startsWith('/assets/') ||
      reqPath.startsWith('/src/') ||
      reqPath.startsWith('/@') ||
      reqPath.startsWith('/node_modules/') ||
      reqPath === '/favicon.ico' ||
      reqPath === '/robots.txt' ||
      reqPath === '/sitemap.xml' ||
      reqPath === '/llms.txt' ||
      reqPath === '/llms-full.txt' ||
      (/\.[a-z0-9]{1,8}$/i.test(reqPath) && reqPath.toLowerCase() !== '/sitemap.html')
    ) {
      return next();
    }

    const match = resolveRouteFromLocation({
      pathname: reqPath,
      search: req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '',
    });

    if (match.shouldRedirect && match.canonicalPath && match.canonicalPath !== reqPath) {
      const queryIdx = req.url.indexOf('?');
      const querySuffix = queryIdx >= 0 ? req.url.slice(queryIdx) : '';
      return res.redirect(301, `${match.canonicalPath}${querySuffix}`);
    }

    return next();
  });
}
