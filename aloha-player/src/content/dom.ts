/**
 * Trusted static markup helpers.
 *
 * The player builds its chrome from constant strings defined in this extension
 * (never from page content), but `innerHTML` still trips Mozilla's linter and is
 * a habit worth avoiding. Parsing through DOMParser keeps the authoring style
 * while leaving no dynamic innerHTML assignment in the shipped bundle.
 */

const parser = new DOMParser();

export function parseHtml(markup: string): Element[] {
  const doc = parser.parseFromString(`<body>${markup}</body>`, 'text/html');
  return Array.from(doc.body.children);
}

/** Replaces an element's children with freshly parsed trusted markup. */
export function setMarkup(target: Element, markup: string): void {
  target.replaceChildren(...parseHtml(markup));
}

/** Replaces children with a single parsed node (used for icon swaps). */
export function setIcon(target: Element, svgMarkup: string): void {
  target.replaceChildren(...parseHtml(svgMarkup));
}
