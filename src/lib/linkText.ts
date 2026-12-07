/**
 * Custom marked extension for `[[link|text]]` inline links.
 *
 * Tokenizes `[[/path|보여줄 텍스트]]` into a `linkText` token with
 * `{ type: 'linkText', link, text }` — render via LinkText.svelte.
 */
export function markedLinkText(): any {
  return {
    extensions: [
      {
        name: 'linkText',
        level: 'inline',
        start(src: string) {
          return src.match(/\[\[/)?.index;
        },
        tokenizer(src: string) {
          const match = src.match(/^\[\[([^\]]+?)\]\]/);
          if (match) {
            const inner = match[1];
            const pipeIdx = inner.indexOf('|');
            const link = pipeIdx >= 0 ? inner.slice(0, pipeIdx).trim() : inner.trim();
            const text = pipeIdx >= 0 ? inner.slice(pipeIdx + 1).trim() : inner.trim();
            return {
              type: 'linkText',
              raw: match[0],
              link,
              text: text || link
            };
          }
        }
      }
    ]
  };
}
