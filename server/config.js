import fs from 'node:fs';

/**
 * Parse providers.config.json. Plain JSON is expected (documentation lives in
 * "_comment" fields), but // and /* *\/ comments are tolerated too, so adding
 * your own notes will not break the server. Comment markers inside strings,
 * such as the // in URLs, are left alone.
 */
export function parseConfig(text) {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];
    if (inString) {
      out += c;
      if (c === '\\') {
        out += next ?? '';
        i++;
      } else if (c === '"') {
        inString = false;
      }
    } else if (c === '"') {
      inString = true;
      out += c;
    } else if (c === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && next === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++;
      i++;
    } else {
      out += c;
    }
  }
  // Allow trailing commas.
  out = out.replace(/,(\s*[}\]])/g, '$1');
  return stripComments(JSON.parse(out));
}

function stripComments(value) {
  if (Array.isArray(value)) return value.map(stripComments);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => !k.startsWith('_comment'))
        .map(([k, v]) => [k, stripComments(v)]),
    );
  }
  return value;
}

export function loadConfigFile(path) {
  return parseConfig(fs.readFileSync(path, 'utf8'));
}
