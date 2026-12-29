// The Operations operator: one face with a headset, the same in Operations, in Project mail and in the city. It is who you talk to.

/** The operator, drawn in the color of the words around it. `busy`: the eyes look about while it thinks (operator.css). */
export const operatorSvg = (size = 24, busy = false) =>
  `<svg class="so-op${busy ? ' busy' : ''}" width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true" focusable="false">
  <path d="M6.5 24.5v-2C6.5 12.8 14.3 5 24 5s17.5 7.8 17.5 17.5v2" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
  <rect x="11" y="11" width="26" height="27" rx="12" fill="currentColor"/>
  <rect x="3.5" y="21" width="6" height="12" rx="3" fill="currentColor"/>
  <rect x="38.5" y="21" width="6" height="12" rx="3" fill="currentColor"/>
  <path d="M6.5 32.5c0 6.4 4.2 10.2 11.2 10.4" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="20.5" cy="43" r="2.7" fill="currentColor"/>
  <g class="so-eyes" fill="var(--so-eye, var(--so-panel, #fff))"><rect x="17.6" y="20" width="4" height="7.6" rx="2"/><rect x="26.4" y="20" width="4" height="7.6" rx="2"/></g>
</svg>`;

/** The same as an address a stylesheet can load, in two colors. */
export const operatorUrl = (ink: string, eye: string) =>
  `data:image/svg+xml,${encodeURIComponent(operatorSvg(48).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replaceAll('currentColor', ink).replace(/var\(--so-eye[^"]*/, eye))}`;
