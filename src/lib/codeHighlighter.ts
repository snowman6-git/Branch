// 코드 하이라이팅 — @tanstack/highlight 싱글턴.
// 필요한 언어만 import (번들 최소화). 미등록 언어는 plaintext로 폴백.
import { createHighlighter, escapeHtml } from '@tanstack/highlight/core';
import { ts } from '@tanstack/highlight/languages/ts';
import { js } from '@tanstack/highlight/languages/js';
import { json } from '@tanstack/highlight/languages/json';
import { shell } from '@tanstack/highlight/languages/shell';
import { python } from '@tanstack/highlight/languages/python';
import { rust } from '@tanstack/highlight/languages/rust';
import { html } from '@tanstack/highlight/languages/html';
import { css } from '@tanstack/highlight/languages/css';
import { markdown } from '@tanstack/highlight/languages/markdown';
import { yaml } from '@tanstack/highlight/languages/yaml';
import { toml } from '@tanstack/highlight/languages/toml';
import { sql } from '@tanstack/highlight/languages/sql';
import { go } from '@tanstack/highlight/languages/go';
import { svelte } from '@tanstack/highlight/languages/svelte';
import { vue } from '@tanstack/highlight/languages/vue';
import { tsx } from '@tanstack/highlight/languages/tsx';
import { jsx } from '@tanstack/highlight/languages/jsx';
import { cpp } from '@tanstack/highlight/languages/cpp';
import { c } from '@tanstack/highlight/languages/c';
import { java } from '@tanstack/highlight/languages/java';
import { kotlin } from '@tanstack/highlight/languages/kotlin';
import { swift } from '@tanstack/highlight/languages/swift';
import { ruby } from '@tanstack/highlight/languages/ruby';
import { php } from '@tanstack/highlight/languages/php';
import { lua } from '@tanstack/highlight/languages/lua';
import { r } from '@tanstack/highlight/languages/r';
import { diff } from '@tanstack/highlight/languages/diff';
import { dockerfile } from '@tanstack/highlight/languages/dockerfile';
import { makefile } from '@tanstack/highlight/languages/makefile';
import { nginx } from '@tanstack/highlight/languages/nginx';
import { ini } from '@tanstack/highlight/languages/ini';
import { properties } from '@tanstack/highlight/languages/properties';
import { graphql } from '@tanstack/highlight/languages/graphql';
import { plaintext } from '@tanstack/highlight/languages/plaintext';
import { createThemeCss } from '@tanstack/highlight/theme';
import githubDark from '@tanstack/highlight/themes/github-dark';
import githubLight from '@tanstack/highlight/themes/github-light';

const highlighter = createHighlighter({
  languages: [ts, js, json, shell, python, rust, html, css, markdown, yaml, toml, sql, go, svelte, vue, tsx, jsx, cpp, c, java, kotlin, swift, ruby, php, lua, r, diff, dockerfile, makefile, nginx, ini, properties, graphql, plaintext],
});

// 테마 CSS — data-theme="dark" 기준으로 다크/라이트 전환
export const themeCss = createThemeCss({
  light: githubLight,
  dark: githubDark,
  darkSelector: '[data-theme="dark"]',
  lightSelector: ':root',
  codeBlockSelector: '.code-wrap pre',
  includeBaseStyles: true,
});

export function highlightCode(text: string, lang: string): string {
  try {
    const { tokens } = highlighter.tokenize(text, { lang: lang || 'plaintext' });
    return tokens
      .map((t) => (t.className ? `<span class="th-${t.className}">${escapeHtml(t.value)}</span>` : escapeHtml(t.value)))
      .join('');
  } catch {
    return escapeHtml(text);
  }
}
