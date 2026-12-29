import React, { useEffect } from 'react';
import {
  OG_IMAGE_PATH,
  RouteKey,
  applyRouteOverlay,
  buildCanonicalPath,
  buildStructuredDataGraph,
  getRouteSeoEntry,
  resolveClientOrigin,
} from '../shared/seoRoutes';
import { usePublicVisibility } from '../lib/visibilityClient';

interface SEOHeadProps {
  routeKey?: RouteKey;
  weekNumber?: number;
  customTitle?: string;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel: string, href: string, extra?: Record<string, string>): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
  if (extra) {
    Object.entries(extra).forEach(([k, v]) => el?.setAttribute(k, v));
  }
}

export const SEOHead: React.FC<SEOHeadProps> = ({
  routeKey = 'overview' as RouteKey,
  weekNumber,
  customTitle,
}) => {
  const visibility = usePublicVisibility();

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const origin = resolveClientOrigin();
    const resolvedRouteKey: RouteKey = routeKey;
    const baseRoute = getRouteSeoEntry(resolvedRouteKey);
    const route = applyRouteOverlay(baseRoute, visibility);
    const canonicalPath = buildCanonicalPath(resolvedRouteKey, weekNumber);
    const canonicalUrl = `${origin}${canonicalPath}`;
    const ogImageUrl = `${origin}${OG_IMAGE_PATH}`;

    const resolvedTitle =
      customTitle ||
      (routeKey === 'week-studio' && weekNumber ? `Week ${weekNumber} Studio | RangeCraft AU` : route.title);

    document.title = resolvedTitle;

    upsertMeta('name', 'description', route.description);
    upsertMeta('name', 'keywords', route.keywords.join(', '));
    upsertMeta(
      'name',
      'robots',
      route.indexable
        ? 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'
        : 'noindex, nofollow'
    );

    upsertLink('canonical', canonicalUrl);
    upsertLink('alternate', `${origin}/llms.txt`, { type: 'text/plain', title: 'LLM Context' });

    // OpenGraph (Facebook Groups, Reddit, LinkedIn, Slack, WhatsApp, Discord)
    upsertMeta('property', 'og:site_name', 'RangeCraft AU');
    upsertMeta('property', 'og:locale', 'en_AU');
    upsertMeta('property', 'og:type', 'website');
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:title', resolvedTitle);
    upsertMeta('property', 'og:description', route.description);
    upsertMeta('property', 'og:image', ogImageUrl);
    upsertMeta('property', 'og:image:width', '1200');
    upsertMeta('property', 'og:image:height', '630');

    // Twitter / X
    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:url', canonicalUrl);
    upsertMeta('name', 'twitter:title', resolvedTitle);
    upsertMeta('name', 'twitter:description', route.description);
    upsertMeta('name', 'twitter:image', ogImageUrl);

    // Australian GEO signals
    upsertMeta('name', 'geo.region', 'AU-VIC');
    upsertMeta('name', 'geo.placename', 'Melbourne');
    upsertMeta('name', 'geo.position', '-37.8136;144.9631');
    upsertMeta('name', 'ICBM', '-37.8136, 144.9631');

    // Dynamic Schema.org JSON-LD Graph
    const graph = buildStructuredDataGraph({
      origin,
      route,
      canonicalUrl,
      weekNumber,
      visibility,
    });
    let ldScript = document.getElementById('rangecraft-jsonld') as HTMLScriptElement | null;
    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.id = 'rangecraft-jsonld';
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }
    ldScript.textContent = JSON.stringify(graph);
  }, [routeKey, weekNumber, customTitle, visibility]);

  return null;
};
