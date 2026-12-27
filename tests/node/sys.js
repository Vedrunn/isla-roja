// Node's files for the tests in the browser (tests/run.html). A .gz comes unpacked already: gunzipSync only hands it on.
const open = (url, bin) => { const x = new XMLHttpRequest(); x.open('GET', url, false); if (bin) x.overrideMimeType('text/plain; charset=x-user-defined'); x.send(); return x; };
export const readFileSync = (url, enc) => { const u = String(url); if (globalThis.UNPACKED?.[u]) return globalThis.UNPACKED[u]; const x = open(u, !enc); if (x.status !== 200) throw new Error(`no file ${u}`); return enc ? x.responseText : Uint8Array.from(x.responseText, (c) => c.charCodeAt(0) & 255); };
export const existsSync = (url) => { const x = new XMLHttpRequest(); x.open('HEAD', String(url), false); x.send(); return x.status === 200; };
export const gunzipSync = (b) => b; export const register = () => {};
