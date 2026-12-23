const NS = 'http://www.w3.org/2000/svg';

/**
 * Appends an `<svg>` of one path in a 24×24 box to `parent`, hidden from screen readers, and
 * returns the path, whose `d` can be changed. The panel's own icons; `icon()` draws a piece's.
 */
export function glyph(parent: Element, d = ''): SVGPathElement {
  const svg = parent.appendChild(document.createElementNS(NS, 'svg'));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = svg.appendChild(document.createElementNS(NS, 'path'));
  path.setAttribute('d', d);
  return path;
}
