// The key words of a concept name, for matching names without a model call: a plan
// concept to the probe question on it, and concepts of different goals in the
// knowledge graph. ponytail: plain word overlap with a crude plural strip; a model
// could judge sameness if this links or misses too much.
const stop = new Set(('the and for with how what why when your you are its from into that this which can does ' +
  'also like after before about their them they not only one two use using used make makes').split(' '));
const stem = (w: string) => w.replace(/ies$/, 'y').replace(/(x|ch|sh|ss)es$/, '$1').replace(/([^s])s$/, '$1');

export const words = (name: string) =>
  new Set(name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !stop.has(w)).map(stem));

// How much of a's key words b shares: 1 when b holds all of them.
export function covers(a: Set<string>, b: Set<string>): number {
  if (!a.size) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / a.size;
}
