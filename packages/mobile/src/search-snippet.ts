// A search hit's text as a list row shows it: the computer sends the message as written, on one
// line, and a row draws no Markdown, so the marks that would only read as noise go. Bullets and
// quotes stay: flattened to one line they cannot be told from a dash or a comparison.
export function plainSnippet(snippet: string): string {
  return snippet
    .replace(/!?\[([^\]]*)\]\((?=[^)\s]*[./#])[^)\s]*\)/g, '$1')
    .replace(/(\*\*|__|~~|`+)/g, '')
    .replace(/(^|\s|…)#{1,6}\s+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
}
