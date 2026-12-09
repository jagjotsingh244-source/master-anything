// A tutor reply in teaching: Markdown, plus at most one visual (DECISION-b4cf24df):
// a ```mermaid diagram, an ```svg drawing (cleaned before display), or a web
// image the app saved into the goal folder. A visual that fails is left out.
import { useEffect, useRef } from 'react';
import { Marked } from 'marked';
import DOMPurify from 'dompurify';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const svgOnly = { USE_PROFILES: { svg: true, svgFilters: true } };

function html(text: string, slug: string): string {
  const md = new Marked({
    renderer: {
      code({ text: src, lang }) {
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
    },
  });
  return DOMPurify.sanitize(md.parse(text, { async: false }), {
    USE_PROFILES: { html: true, svg: true, svgFilters: true },
    // DOMPurify's default, with https: and ma-image: as the only schemes. The page's CSP
    // (img-src 'self' data: ma-image:) still stops any remote image.
    ALLOWED_URI_REGEXP: /^(?:https:|ma-image:|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  });
}
DOMPurify.addHook('afterSanitizeAttributes', (n) => { if (n.tagName === 'A') n.setAttribute('target', '_blank'); });

let n = 0;
async function draw(fig: HTMLElement) {
  const { default: mermaid } = await import('mermaid'); // large: loaded only when a diagram appears
  mermaid.initialize({
    startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, theme: 'base',
    themeVariables: { fontFamily: 'Inter Variable, system-ui, sans-serif', fontSize: '14px', primaryColor: '#F3EFE6',
      primaryBorderColor: '#CFC9BB', primaryTextColor: '#1C1B19', lineColor: '#8A857A', secondaryColor: '#FFFFFF', tertiaryColor: '#FFFEFB' },
  });
  try { fig.innerHTML = (await mermaid.render(`mermaid-${++n}`, decodeURIComponent(fig.dataset.src ?? ''))).svg; } catch { fig.remove(); }
}

export function Rich({ text, slug, className }: { text: string; slug: string; className: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.querySelectorAll<HTMLElement>('figure.mermaid').forEach(draw);
    el.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => img.closest('figure')?.remove()));
    el.querySelectorAll('figure.visual:not(.mermaid):not(.photo)').forEach((f) => { if (!f.querySelector('svg')) f.remove(); });
  }, [text]);
  return <div ref={ref} className={className} dangerouslySetInnerHTML={{ __html: html(text, slug) }} />;
}
