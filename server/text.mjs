const BINARY = /^(image\/(?!svg)|audio\/|video\/|font\/|application\/(pdf|zip|gzip|x-7z|x-rar|x-tar|java-archive|vnd\.(openxmlformats|ms-)))/i;
const TEXT = /^text\/|[/+](json|xml|javascript)\b/i;

/** Gives the body as text, or in base64 if it is a picture or another file */
export function readBody(buffer, contentType = '') {
  const text = BINARY.test(contentType) ? undefined : toText(buffer, contentType);
  return text === undefined && buffer.length ? { body: '', binary: buffer.toString('base64') } : { body: text ?? '' };
}

function toText(buffer, contentType) {
  const charset = contentType.match(/charset\s*=\s*"?([^\s;"]+)/i)?.[1] ?? mark(buffer);
  if (charset) {
    try {
      return new TextDecoder(charset).decode(buffer);
    } catch {
      // An unknown charset, so find out
    }
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    if (!text.includes('\0')) return text;
  } catch {
    // Not UTF-8
  }
  // What browsers assume for text that does not name its charset
  return TEXT.test(contentType) ? new TextDecoder('windows-1252').decode(buffer) : undefined;
}

function mark(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return 'utf-16le';
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return 'utf-16be';
}
