export const DIALOGUE_MAX_BYTES = 255;
export const DEFAULT_DIALOGUE_PAUSE_ICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M6 4h4v2h3v2l-5 4-5-4V6h3V4z" fill="white" stroke="#181818"/></svg>');

const encoder = new TextEncoder();

export function utf8ByteLength(value: string): number {
  return encoder.encode(value).length;
}

export function truncateUtf8(value: string, maxBytes = DIALOGUE_MAX_BYTES): string {
  let result = '';
  let bytes = 0;

  for (const character of value) {
    const characterBytes = encoder.encode(character).length;
    if (bytes + characterBytes > maxBytes) break;
    result += character;
    bytes += characterBytes;
  }

  return result;
}
