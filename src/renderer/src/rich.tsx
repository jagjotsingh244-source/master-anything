// A tutor reply: Markdown, plus at most one visual (DECISION-42c0fca4): a
// ```mermaid diagram or chart, an ```svg drawing (cleaned before display), a web
// image the app saved into the goal folder, a formula (KaTeX), or an ```explore
// interactive in a sandboxed frame (NFR-8; served by src/main). A visual that
// fails is left out. Editorial touches (docs/DESIGN.md): quotes from the
// learner's files become pull-quotes with their source, the question to answer
// is set apart, Sources become a footnote.
import { useEffect, useMemo, useRef } from 'react';
import { Marked, type TokenizerAndRendererExtension } from 'marked';
import DOMPurify from 'dompurify';
import katex from 'katex';
import { blockMath, inlineMath, tidy } from './text.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const svgOnly = { USE_PROFILES: { svg: true, svgFilters: true } };

// A formula that fails to parse shows as its source, never as an error.
function tex(src: string, displayMode: boolean): string {
  try { return katex.renderToString(src, { displayMode, output: 'html', throwOnError: true }); } catch { return `<code>${esc(src)}</code>`; }
}
const math: TokenizerAndRendererExtension[] = [
  { name: 'blockMath', level: 'block', start: (s) => s.match(/^\$\$/m)?.index,
    tokenizer(s) { const m = s.match(blockMath); if (m) return { type: 'blockMath', raw: m[0], text: m[1] }; },
    renderer: (t) => `<div class="formula">${tex(t.text, true)}</div>` },
  { name: 'inlineMath', level: 'inline', start: (s) => { const i = s.indexOf('$'); return i < 0 ? undefined : i; },
    tokenizer(s) { const m = s.match(inlineMath); if (m) return { type: 'inlineMath', raw: m[0], text: m[1] ?? m[2], display: m[1] !== undefined }; },
    renderer: (t) => tex(t.text, t.display) },
];

const md = (slug: string, explorables = 0) => new Marked({
  extensions: math,
  renderer: {
    code({ text: src, lang }) {
      if (lang === 'explore') return explorables++ ? '' : '<figure class="visual explore"></figure>'; // the first one only, as src/main serves
      // Encoded: DOMPurify drops attributes containing "-->", and every Mermaid arrow does.
      if (lang === 'mermaid') return `<figure class="visual mermaid" data-src="${encodeURIComponent(src)}"></figure>`;
      if (lang === 'svg') return `<figure class="visual">${DOMPurify.sanitize(src, svgOnly)}</figure>`;
      return false; // ordinary code block
    },
    image({ href, title, text: caption }) {
      const file = href.match(/^images\/([0-9a-f]{16}\.(?:png|jpg|gif|webp))$/)?.[1];
      if (!file) return ''; // only images the app saved; never a remote address
      const source = title && /^https:\/\//i.test(title) ? ` · <a href="${esc(title)}">Source</a>` : '';
      return `<figure class="visual photo"><img src="ma-image://goal/${encodeURIComponent(slug)}/${file}" alt="${esc(caption)}">` +
        `<figcaption>${esc(caption)}${source}</figcaption></figure>`;
    },
    // "> quote\n> — notes.md, page 2": the last "— source" line becomes the caption.
    blockquote({ tokens }) {
      const body = this.parser.parse(tokens);
      const m = body.match(/(<p>|\n|<br>)\s*(?:—|–|--)\s*([^<\n]+?)\s*<\/p>\s*$/);
      if (!m) return `<blockquote>${body}</blockquote>`;
      const quote = body.slice(0, m.index) + (m[1] === '<p>' ? '' : '</p>');
      return `<figure class="quote"><blockquote>${quote}</blockquote><figcaption>${m[2]}</figcaption></figure>`;
    },
  },
});

function html(text: string, slug: string): string {
  return DOMPurify.sanitize(md(slug).parse(tidy(text), { async: false }), {
    USE_PROFILES: { html: true, svg: true, svgFilters: true },
    // DOMPurify's default, with https: and ma-image: as the only schemes. The page's CSP
    // (img-src 'self' data: ma-image:) still stops any remote image.
    ALLOWED_URI_REGEXP: /^(?:https:|ma-image:|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  });
}
DOMPurify.addHook('afterSanitizeAttributes', (n) => { if (n.tagName === 'A') n.setAttribute('target', '_blank'); });

// Diagrams and charts in the app's colours (docs/DESIGN.md tokens).
const palette = ['#A4502E', '#5E7D6A', '#6A6A8E', '#8A6A3E', '#7A5C7A', '#B9B2A3'];
let mermaidReady: Promise<typeof import('mermaid').default> | undefined;
const loadMermaid = () => (mermaidReady ??= import('mermaid').then(({ default: mermaid }) => { // large: loaded only when a diagram appears
  mermaid.initialize({
    startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, theme: 'base',
    themeVariables: { dropShadow: 'none', useGradient: false, // the design has no shadows or gradients
      fontFamily: 'Inter Variable, system-ui, sans-serif', fontSize: '14px', primaryColor: '#F3EFE6',
      primaryBorderColor: '#CFC9BB', primaryTextColor: '#1C1B19', lineColor: '#8A857A', secondaryColor: '#FFFFFF', tertiaryColor: '#FFFEFB',
      ...Object.fromEntries(palette.map((c, i) => [`pie${i + 1}`, c])), pieStrokeColor: '#FFFFFF', pieOuterStrokeColor: '#CFC9BB',
      pieSectionTextColor: '#FFFFFF', pieTitleTextColor: '#1C1B19', pieLegendTextColor: '#33302B',
      xyChart: { backgroundColor: '#FFFFFF', plotColorPalette: palette.join(', '), titleColor: '#1C1B19',
        xAxisLabelColor: '#5F5B52', yAxisLabelColor: '#5F5B52', xAxisTitleColor: '#5F5B52', yAxisTitleColor: '#5F5B52',
        xAxisLineColor: '#CFC9BB', yAxisLineColor: '#CFC9BB', xAxisTickColor: '#CFC9BB', yAxisTickColor: '#CFC9BB' } },
  });
  return mermaid;
}));

let n = 0;
async function draw(fig: HTMLElement) {
  const mermaid = await loadMermaid();
  try { fig.innerHTML = (await mermaid.render(`mermaid-${++n}`, decodeURIComponent(fig.dataset.src ?? ''))).svg; } catch { fig.remove(); }
}

// Editorial touches on the rendered reply: a bold-only paragraph reads as a
// heading, "Question 2 of 6" as a kicker, Sources as a footnote; the question
// to answer (the last paragraph with a "?", among the last two blocks) is set
// apart, under Your turn when it is the learner's turn now; report marks
// "(solid)" and "(shaky)" become tags.
function shape(el: HTMLElement, turn: boolean) {
  el.querySelectorAll(':scope > .turn').forEach((k) => k.remove()); // from an earlier pass, when it was the learner's turn
  const blocks = [...el.children] as HTMLElement[];
  const text = (b: Element) => (b.textContent ?? '').trim();
  const boldOnly = (p: Element) => p.children.length === 1 && p.firstElementChild!.tagName === 'STRONG' && text(p.firstElementChild!) === text(p);
  const short = (p: Element) => text(p).length < 80; // a bold heading, not a bold question
  for (const p of blocks.filter((b) => b.tagName === 'P')) {
    if (/^Sources?:/.test(text(p))) p.classList.add('sources');
    else if (/^[—–] /.test(text(p)) && p.previousElementSibling?.tagName === 'PRE') p.classList.add('caption');
    else if (boldOnly(p) && /^Question \d+ of \d+$/.test(text(p))) p.classList.add('kicker', 'qnum');
  }
  const ask = blocks.length > 1 ? blocks.slice(-2).reverse()
    .find((b) => b.tagName === 'P' && !b.classList.contains('sources') && !b.classList.contains('qnum') && text(b).includes('?')) : undefined;
  if (ask) {
    ask.classList.add('ask');
    if (turn) ask.insertAdjacentHTML('beforebegin', '<p class="kicker turn">Your turn</p>');
  }
  for (const p of blocks) if (p.tagName === 'P' && p !== ask && boldOnly(p) && short(p) && !p.classList.contains('qnum')) p.classList.add('lead');
  if (!el.classList.contains('report')) return;
  const verdict = el.querySelector(':scope > h2:first-child');
  if (verdict) verdict.className = 'verdict-head' + (text(verdict) === 'Goal reached' ? ' ok' : '');
  for (const s of el.querySelectorAll('strong')) {
    const m = text(s).match(/^(.*?)\s*\((solid|shaky)\):?$/);
    if (m) s.outerHTML = `<strong>${esc(m[1])}</strong> <span class="mark-tag ${m[2]}">${m[2]}</span>`;
  }
}

// Words of a reply being written arrive as grain out of focus and settle sharp (owner's reference
// video, 2026-12-14). born[i]: when character i of the text first showed. A word younger than
// GRAIN_MS is wrapped in a span whose animation starts that long ago, so every redraw of the reply
// carries each word's animation on where it was.
const GRAIN_MS = 900;
function grain(el: HTMLElement, born: number[], now: number) {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) =>
    n.parentElement?.closest('svg, .katex, figure, pre') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const nodes: Text[] = [];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) nodes.push(n as Text);
  let at = 0;
  for (const n of nodes) {
    const t = n.data, start = at;
    at += t.length;
    if (now - (born[at - 1] ?? now) >= GRAIN_MS) continue; // all of it has settled
    const out = document.createDocumentFragment();
    for (const m of t.matchAll(/\S+\s*|\s+/g)) {
      const age = now - (born[start + m.index!] ?? now);
      if (age >= GRAIN_MS || !m[0].trim()) { out.append(m[0]); continue; }
      const s = document.createElement('span');
      s.className = 'g';
      s.style.animationDelay = `${-age}ms`;
      s.textContent = m[0];
      out.append(s);
    }
    n.replaceWith(out);
  }
}

// at: the message's place in the chat, which names its explorable (ma-explore://goal/<goal>/<at>).
// badge: a small label over the message (TeachBack's "Hint 2"), drawn by CSS from data-badge.
export function Rich({ text, slug, className, live, turn, at, badge }: { text: string; slug: string; className: string; live?: boolean; turn?: boolean; at?: number; badge?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const born = useRef<number[]>([]);
  const __html = useMemo(() => html(text, slug), [text, slug]); // not re-parsed on every keystroke in the composer
  useEffect(() => {
    const el = ref.current!;
    if (!live) el.querySelectorAll<HTMLElement>('figure.mermaid').forEach(draw); // a half-written diagram waits
    el.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => img.closest('figure')?.remove()));
    el.querySelectorAll('figure.visual:not(.mermaid):not(.photo):not(.explore)').forEach((f) => { if (!f.querySelector('svg')) f.remove(); });
    // An explorable runs once its reply is saved, in a frame sandboxed to a unique origin.
    if (!live) el.querySelectorAll('figure.explore:empty').forEach((f) => {
      if (at === undefined) return f.remove();
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.title = 'Interactive explorable';
      frame.src = `ma-explore://goal/${encodeURIComponent(slug)}/${at}`;
      f.append(frame);
    });
    shape(el, !!turn && !live);
    if (live) {
      const now = performance.now(), b = born.current, n = (el.textContent ?? '').length;
      while (b.length < n) b.push(now);
      b.length = n;
      grain(el, b, now);
    }
  }, [text, live, turn, at, slug]);
  return <div ref={ref} className={className + (live ? ' live' : '')} data-badge={badge} dangerouslySetInnerHTML={{ __html }} />;
}
