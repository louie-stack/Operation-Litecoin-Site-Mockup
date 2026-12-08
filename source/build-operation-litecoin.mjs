// Builds operation-litecoin.html from features/operation-litecoin/page.html.template,
// dropping in the current main-site header and footer from index.html and versioning
// the page's CSS/JS so returning visitors never see a stale copy.
// Run on its own: node -e "import('./scripts/build-operation-litecoin.mjs').then(m=>m.buildOperationLitecoin())"
import {readFile, writeFile, readdir, rm} from 'node:fs/promises';
import {build} from 'esbuild';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {load} from 'cheerio';

const root = fileURLToPath(new URL('..', import.meta.url));
const URL_ = 'https://www.litvm.com/operation-litecoin';
const TITLE = 'Operation Litecoin: Core v24 | LitVM';
const DESC = "Help test Litecoin's next major software release and contribute to a stronger, more reliable network. $1,000 in LTC rewards for 10 selected participants.";
const OG = 'https://www.litvm.com/operation-litecoin-assets/og.jpg';

// hash on LF-normalised content so Windows checkouts produce the same version as Vercel
const hashOf = async (file) => createHash('sha256').update((await readFile(path.join(root, file), 'utf8')).replace(/\r\n/g, '\n')).digest('hex').slice(0, 12);

export async function buildOperationLitecoin() {
  const $ = load(await readFile(path.join(root, 'features/operation-litecoin/page.html.template'), 'utf8'));
  const site = load(await readFile(path.join(root, 'index.html'), 'utf8'));
  if (!site('.nav-wrap').length || !site('footer.site-footer').length) throw Error('Current shared navigation/footer missing');
  $('.nav-wrap').replaceWith(site('.nav-wrap').first().clone());
  $('footer').replaceWith(site('footer.site-footer').first().clone());

  $('head').append(
    `<link rel="canonical" href="${URL_}">` +
    `<meta property="og:type" content="website"><meta property="og:title" content="${TITLE}"><meta property="og:description" content="${DESC}"><meta property="og:url" content="${URL_}"><meta property="og:image" content="${OG}">` +
    `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@LitecoinVM"><meta name="twitter:title" content="${TITLE}"><meta name="twitter:description" content="${DESC}"><meta name="twitter:image" content="${OG}">`
  );

  // absolute paths so the clean /operation-litecoin route resolves everything
  $('[src],[href]').each((_, el) => {
    for (const attr of ['src', 'href']) {
      const value = $(el).attr(attr);
      if (value && /^(css|js|images|fonts)\//.test(value)) $(el).attr(attr, '/' + value);
    }
  });

  $('script').remove();
  // bundle the living paintings + smooth scroll into a content-hashed file
  const bundle = await build({entryPoints: [path.join(root, 'features/operation-litecoin/main.js')], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'eof'});
  const code = bundle.outputFiles[0].contents;
  const appFile = 'operation-litecoin-app.' + createHash('sha256').update(code).digest('hex').slice(0, 12) + '.js';
  for (const f of await readdir(path.join(root, 'js'))) if (/^operation-litecoin-app\.[a-f0-9]+\.js$/.test(f)) await rm(path.join(root, 'js', f));
  await writeFile(path.join(root, 'js', appFile), code);
  const [navHash, pageJs, pageCss] = await Promise.all([hashOf('js/litvm-nav.js'), hashOf('js/operation-litecoin.js'), hashOf('css/operation-litecoin.css')]);
  $('link[href="/css/operation-litecoin.css"]').attr('href', '/css/operation-litecoin.css?v=' + pageCss);
  $('body').append(
    '<script src="https://d3e54v103j8qbb.cloudfront.net/js/jquery-3.5.1.min.dc5e7f18c8.js?site=6833efad3334fbf8a866af59"></script>' +
    '<script src="https://cdn.prod.website-files.com/gsap/3.14.2/gsap.min.js"></script>' +
    '<script src="/js/webflow.js"></script>' +
    `<script src="/js/litvm-nav.js?v=${navHash}"></script>` +
    `<script defer src="/js/${appFile}"></script>` +
    `<script defer src="/js/operation-litecoin.js?v=${pageJs}"></script>`
  );

  await writeFile(path.join(root, 'operation-litecoin.html'), $.html().replace(/[ \t]+$/gm, ''));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await buildOperationLitecoin();
