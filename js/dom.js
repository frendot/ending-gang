// Tiny DOM helpers. Text always goes in as text nodes (never HTML); safeText rejects the sharp s (12.2).
import { safeText } from './data.js';
export function h(tag, cls = '', kids = [], attrs = {}) {
  const e = document.createElement(tag); if (cls) e.className = cls;
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  for (const k of [].concat(kids)) if (k !== null && k !== undefined) e.append(typeof k === 'string' || typeof k === 'number' ? document.createTextNode(safeText(k)) : k);
  return e;
}
export const clear = (e) => { while (e.firstChild) e.firstChild.remove(); };
