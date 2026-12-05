// A small, safe renderer for what models write: paragraphs, headings, lists, quotes, tables, links and
// code. Everything is escaped first, so a reply can never put live HTML on the page. It is run again on
// every streamed piece, so an unfinished code block or list has to look right too.

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

function link(url: string, text: string) {
  return `<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`;
}

/** Bold, links and bare addresses in text that is already escaped. */
function emphasis(s: string) {
  return s
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, (_m, text: string, url: string) => link(url, text))
    // A link to a file on this computer can't be opened from here: keep its name.
    .replace(/\[([^\]\n]+)\]\((?!https?:|mailto:)[^)\n]*\)/g, '$1')
    .replace(/(^|[\s(])((?:https?:\/\/)[^\s<)]+[^\s<).,;:!?])/g, (_m, pre: string, url: string) => `${pre}${link(url, url)}`)
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*\n]*?)\*(?![*\w])/g, '$1<em>$2</em>')
    .replace(/(^|[^_\w])_([^_\s][^_\n]*?)_(?![_\w])/g, '$1<em>$2</em>')
    .replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
}

function inline(raw: string) {
  // `code` is taken out first so nothing inside it is read as bold or a link.
  return raw.split(/(`[^`\n]+`)/g).map((piece) =>
    piece.length > 2 && piece.startsWith('`') && piece.endsWith('`')
      ? `<code>${escapeHtml(piece.slice(1, -1))}</code>` : emphasis(escapeHtml(piece))).join('');
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

function blocks(text: string) {
  const out: string[] = [];
  const lines = text.split('\n');
  let para: string[] = [];
  const flush = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { flush(); continue; }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) { flush(); out.push(`<h4 class="h${Math.min(3, heading[1].length)}">${inline(heading[2].replace(/\s+#+$/, ''))}</h4>`); continue; }
    if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(line)) { flush(); out.push('<div class="gap"></div>'); continue; }
    if (/^\s*>/.test(line)) {
      flush();
      const quoted: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quoted.push(lines[i++].replace(/^\s*>\s?/, ''));
      i--;
      out.push(`<blockquote>${blocks(quoted.join('\n'))}</blockquote>`);
      continue;
    }
    if (line.includes('|') && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1] ?? '')) {
      flush();
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
      i--;
      out.push(`<div class="table"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${
        rows.map((r) => `<tr>${head.map((_h, n) => `<td>${inline(r[n] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    const item = line.match(/^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/);
    if (item) {
      flush();
      const ordered = /\d/.test(item[2]);
      const items: string[] = [];
      for (; i < lines.length; i++) {
        const m = lines[i].match(/^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/);
        if (m) {
          const todo = m[3].match(/^\[([ xX])\]\s+(.*)$/);
          const deep = Math.min(3, Math.floor(m[1].replace(/\t/g, '  ').length / 2));
          items.push(`<li${deep ? ` class="in${deep}"` : ''}${ordered && !deep ? ` value="${parseInt(m[2], 10)}"` : ''}>${todo ? `<span class="todo">${todo[1] === ' ' ? 'To do' : 'Done'}</span> ${inline(todo[2])}` : inline(m[3])}`);
        } else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) items[items.length - 1] += `<br>${inline(lines[i].trim())}`;
        else break;
      }
      i--;
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.map((x) => `${x}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }
    para.push(line);
  }
  flush();
  return out.join('');
}

export function renderMarkdown(src: string) {
  const out: string[] = [];
  const fence = /(^|\n)[ \t]*(```|~~~)([^\n`]*)\n([\s\S]*?)(?:\n[ \t]*\2[ \t]*(?=\n|$)|$)/g;
  let last = 0;
  for (let m = fence.exec(src); m; m = fence.exec(src)) {
    const start = m.index + m[1].length;
    if (start > last) out.push(blocks(src.slice(last, start)));
    const lang = m[3].trim().split(/\s+/)[0] ?? '';
    out.push(`<div class="code"><div class="code-top"><span>${escapeHtml(lang || 'code')}</span><button type="button" class="owc-copy">Copy</button></div><pre><code>${escapeHtml(m[4])}</code></pre></div>`);
    last = fence.lastIndex;
  }
  if (last < src.length) out.push(blocks(src.slice(last)));
  return out.join('');
}
