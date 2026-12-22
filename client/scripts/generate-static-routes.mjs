import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '../dist');

const BASE_URL = 'https://social.getaipilot.in';

export const STATIC_ROUTES = [
  {
    route: '/',
    title: 'GAP SocialPilot — Social Media Scheduler & Instagram AutoDM',
    description:
      'Upload once and publish everywhere. Schedule Reels, Shorts, and posts, manage your Social Inbox, and automate Instagram DMs with GAP SocialPilot.',
    h1: 'All-in-One Social Media Scheduler & Instagram AutoDM',
    intro:
      'Upload once, schedule across Instagram, YouTube, Facebook, and LinkedIn, and convert comments into leads with official Meta Graph API automations.',
  },
  {
    route: '/pricing',
    title: 'Pricing Plans — GAP SocialPilot Scheduler & AutoDM Suite',
    description:
      'Compare GAP SocialPilot pricing plans for creators and agencies. Unlock multi-channel scheduling, Instagram AutoDM workflows, and AI trend discovery.',
    h1: 'GAP SocialPilot Pricing Plans',
    intro:
      'Transparent plans for content creators, brands, and agencies to schedule multi-platform posts, run Instagram AutoDMs, and scale audience growth.',
  },
  {
    route: '/login',
    title: 'Sign In to GAP SocialPilot — Social Automation Dashboard',
    description:
      'Log in to your GAP SocialPilot workspace to schedule posts, manage connected Instagram and YouTube channels, and monitor AutoDM conversions.',
    h1: 'Sign In to GAP SocialPilot',
    intro:
      'Access your multi-channel publishing queue, Instagram AutoDM automations, unified Social Inbox, and real-time analytics.',
  },
  {
    route: '/privacy',
    title: 'Privacy Policy — GAP SocialPilot by GetAiPilot Universe',
    description:
      'Read the GAP SocialPilot privacy policy covering Meta Graph API permissions, encrypted social tokens, data retention, and user data deletion rights.',
    h1: 'GAP SocialPilot Privacy Policy',
    intro:
      'Learn how GAP SocialPilot collects, encrypts, uses, and protects your account information and connected social platform data.',
  },
  {
    route: '/terms',
    title: 'Terms of Service — GAP SocialPilot Social Automation',
    description:
      'Review the GAP SocialPilot terms of service, acceptable use guidelines, subscription billing terms, and official API compliance policies.',
    h1: 'GAP SocialPilot Terms of Service',
    intro:
      'Review the terms, platform compliance rules, and service conditions governing your use of GAP SocialPilot.',
  },
];

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/"/g, '&quot;');
}

function validateRouteSpec(spec) {
  if (spec.title.length < 45 || spec.title.length > 65) {
    throw new Error(
      `Title length out of 45–65 char range for ${spec.route}: ${spec.title.length} chars ("${spec.title}")`
    );
  }
  if (spec.description.length < 120 || spec.description.length > 160) {
    throw new Error(
      `Description length out of 120–160 char range for ${spec.route}: ${spec.description.length} chars`
    );
  }
}

export function renderRouteHtml(templateHtml, spec) {
  validateRouteSpec(spec);

  const canonicalUrl = spec.route === '/' ? `${BASE_URL}/` : `${BASE_URL}${spec.route}`;
  const safeTitle = escapeHtml(spec.title);
  const safeTitleAttr = escapeAttr(spec.title);
  const safeDescAttr = escapeAttr(spec.description);
  const safeCanonical = escapeAttr(canonicalUrl);

  let html = templateHtml;

  // Replace <title>
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);

  // Replace <meta name="description">
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${safeDescAttr}" />`
  );

  // Replace <link rel="canonical">
  html = html.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${safeCanonical}" />`
  );

  // Sync Open Graph tags
  html = html.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${safeCanonical}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${safeTitleAttr}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${safeDescAttr}" />`
  );

  // Sync Twitter tags
  html = html.replace(
    /<meta\s+name="twitter:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:url" content="${safeCanonical}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${safeTitleAttr}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${safeDescAttr}" />`
  );

  // Inject initial H1 + <p> static shell inside #root
  const shellMarkup =
    `<div id="root" data-static-shell="true">` +
    `<main style="max-width:760px;margin:48px auto;padding:0 20px;font-family:Poppins,system-ui,-apple-system,sans-serif;color:#141413;">` +
    `<h1 style="font-size:28px;line-height:1.25;margin:0 0 12px;font-weight:700;">${escapeHtml(spec.h1)}</h1>` +
    `<p style="font-size:15px;line-height:1.6;margin:0;color:#52524e;">${escapeHtml(spec.intro)}</p>` +
    `</main>` +
    `</div>`;

  if (!/<div\s+id="root"[^>]*>[\s\S]*?<\/div>/i.test(html)) {
    throw new Error('Could not locate <div id="root">...</div> in dist/index.html');
  }
  html = html.replace(/<div\s+id="root"[^>]*>[\s\S]*?<\/div>/i, shellMarkup);

  return html;
}

function main() {
  const indexPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    throw new Error(`Missing build output at ${indexPath}. Run "vite build" first.`);
  }

  const templateHtml = fs.readFileSync(indexPath, 'utf8');

  for (const spec of STATIC_ROUTES) {
    const rendered = renderRouteHtml(templateHtml, spec);
    const targetPath =
      spec.route === '/'
        ? indexPath
        : path.join(distDir, spec.route.replace(/^\/+/, ''), 'index.html');

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, rendered, 'utf8');
    console.log(
      `✓ Generated ${path.relative(distDir, targetPath)} (title=${spec.title.length}c, desc=${spec.description.length}c, canonical=${spec.route})`
    );
  }
}

main();
