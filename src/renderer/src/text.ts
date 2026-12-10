// Text rules for showing tutor replies, kept free of the DOM so
// test/screen.test.ts can check them in Node.

// While a reply streams (NFR-7): hide the hidden last lines the app removes
// once it is done (teach `Answer:` and `Note:`, final `Mark:`), a last line that
// may still become one, and a code fence opened for them.
export function streaming(text: string): string {
  const cut = text.search(/^[ \t]*(?:\*\*)?(?:Answer|Mark):/m);
  let t = cut < 0 ? text : text.slice(0, cut);
  const nl = t.lastIndexOf('\n');
  const last = t.slice(nl + 1).replace(/^[\s*`]+/, '');
  if (last && ['Answer:', 'Mark:'].some((w) => w.startsWith(last))) t = t.slice(0, nl + 1);
  return t.replace(/\n[ \t]*```\w*[ \t]*\n?$/, '').trimEnd();
}

// Model habits tidied before display: a quote wrapped in a code fence (models
// copy teach.md's fenced example) is unwrapped, a "— source" line closing a
// quoted code excerpt moves out under the code as its caption, and a Mermaid flowchart
// direction with stray letters ("flowchart BTW", seen live) is cut back to the
// direction, so the diagram is not lost.
export function tidy(md: string): string {
  const out: string[] = [];
  let open = -1; // index in out of the open fence's first line; -1 outside a fence
  for (const line of md.split('\n')) {
    if (open < 0) { if (/^[ \t]*```/.test(line)) open = out.length; out.push(line); continue; }
    if (!/^[ \t]*```[ \t]*$/.test(line)) { out.push(line); continue; }
    const body = out.slice(open + 1);
    if (body.length && body.every((l) => /^[ \t]*>/.test(l))) { out.splice(open, 1); out.push(''); } // a quote, ended by a blank line
    else if (body.length > 1 && /^[ \t]*[—–] \S/.test(body.at(-1)!) && !/```[ \t]*(explore|mermaid|svg)\b/.test(out[open])) {
      const source = out.pop()!.trim(); out.push(line, '', source); // never inside a visual: src/main reads explorables as written
    }
    else out.push(line);
    open = -1;
  }
  // While a reply streams, a quote's fence is open until its last line arrives.
  if (open >= 0 && /^[ \t]*```[ \t]*$/.test(out[open]) && out.slice(open + 1).every((l) => /^[ \t]*>/.test(l))) out.splice(open, 1);
  return out.join('\n').replace(/^(```mermaid[ \t]*\n[ \t]*(?:flowchart|graph)[ \t]+)(TB|TD|BT|RL|LR)[A-Za-z]+[ \t]*$/gm, '$1$2');
}

// Formulas (DECISION-42c0fca4). Inline $…$ follows pandoc's rule, so money stays
// money: no space just inside the dollars, no digit right after the closing one
// ("$5 and $10" is not a formula). $$…$$ is a display formula, on its own lines
// or inside a sentence.
export const blockMath = /^\$\$([\s\S]+?)\$\$[ \t]*(?:\n|$)/;
export const inlineMath = /^\$\$((?:\\[\s\S]|[^\\$])+?)\$\$|^\$(?![\s$])((?:\\.|[^\\$\n])+?)(?<!\s)\$(?!\d)/;
