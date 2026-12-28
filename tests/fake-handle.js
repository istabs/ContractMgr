// A FileSystemDirectoryHandle over objects, for the tests of the folder of its own of the tasks: directory(name, files)
// with {path: text}. `state` of the folder at the top: gone (the folder is no longer there), permission ('granted',
// 'prompt', 'denied'), answer (what the person says when asked), failWrite (a path, or true: writing fails),
// hang (listing it never answers, as a share that is away).
const error = (name, message) => Object.assign(new Error(message || name), { name });

function directory(name, files) {
  const state = { gone: false, permission: 'granted', answer: 'granted', failWrite: null, hang: false, asked: 0 };
  let clock = 1000;
  const texts = new Map();
  for (const [p, t] of Object.entries(files || {})) texts.set(p, { text: t, lastModified: ++clock });
  const dir = (at) => {
    const prefix = at ? at + '/' : '';
    const handle = {
      kind: 'directory', name: at ? at.split('/').pop() : name, top, at,
      async queryPermission() { return state.permission; },
      async requestPermission() { state.asked++; if (state.permission === 'prompt') state.permission = state.answer; return state.permission; },
      async isSameEntry(other) { return other.top === top && other.at === at; },
      async resolve(other) { return other.top === top && (other.at === at || other.at.startsWith(prefix)) ? other.at.slice(prefix.length).split('/').filter(Boolean) : null; },
      async getDirectoryHandle(n, o) {
        if (state.gone) throw error('NotFoundError');
        if (!(o && o.create) && ![...texts.keys()].some((p) => p.startsWith(prefix + n + '/'))) throw error('NotFoundError');
        return dir(prefix + n);
      },
      async getFileHandle(n, o) {
        const p = prefix + n;
        if (state.gone || (!texts.has(p) && !(o && o.create))) throw error('NotFoundError');
        const fails = () => state.failWrite === true || state.failWrite === p;
        if (!texts.has(p) && fails()) throw error('NoModificationAllowedError', 'the disk refuses it');
        if (!texts.has(p)) texts.set(p, { text: '', lastModified: ++clock });
        return {
          kind: 'file', name: n,
          async getFile() { const f = texts.get(p), bytes = new TextEncoder().encode(f.text); return { size: bytes.length, lastModified: f.lastModified, arrayBuffer: async () => bytes.buffer }; },
          async createWritable() {
            if (fails()) throw error('NoModificationAllowedError', 'the disk refuses it');
            let next = '';
            return { write: async (t) => { next += typeof t === 'string' ? t : new TextDecoder().decode(t); }, close: async () => { texts.set(p, { text: next, lastModified: ++clock }); }, abort: async () => {} };
          }
        };
      },
      async removeEntry(n) { if (!texts.delete(prefix + n)) throw error('NotFoundError'); },
      async *entries() {
        if (state.hang) await new Promise(() => {});
        if (state.gone) throw error('NotFoundError');
        const seen = new Set();
        for (const p of [...texts.keys()]) {
          if (!p.startsWith(prefix)) continue;
          const [first, ...rest] = p.slice(prefix.length).split('/');
          if (seen.has(first)) continue;
          seen.add(first);
          yield [first, { kind: rest.length ? 'directory' : 'file' }];
        }
      }
    };
    return handle;
  };
  const top = {};
  const root = dir('');
  root.state = state;
  root.text = (p) => (texts.has(p) ? texts.get(p).text : null);
  root.put = (p, t) => texts.set(p, { text: t, lastModified: ++clock }); // changed outside the application
  root.drop = (p) => texts.delete(p);
  root.all = () => Object.fromEntries([...texts].map(([p, f]) => [p, f.text]));
  root.sub = dir;
  return root;
}

module.exports = { directory };
