import { readFileSync } from 'node:fs';
import { goals, ideas } from './data.mjs';
const learned = new Set(ideas.map((x) => x[1].toLowerCase())), planned = new Set(goals.flatMap((g) => g.plan.map((p) => p[0].toLowerCase())));
const subjects = new Set(ideas.map((x) => x[2]));
for (const f of process.argv.slice(2)) {
  const j = JSON.parse(readFileSync(f, 'utf8')); console.log('\n=== ' + f);
  const names = {};
  for (const g of j.goals) {
    const own = new Set(ideas.filter((x) => x[3] === g.chat).map((x) => x[2]));
    console.log(` ${g.chat} (${g.next.length})`);
    for (const n of g.next) {
      (names[n.name] ??= []).push(g.chat);
      const flags = [learned.has(n.name.toLowerCase()) && 'LEARNED!', planned.has(n.name.toLowerCase()) && 'IN-PLAN!', !subjects.has(n.subject) && 'NEW-SUBJECT', !own.has(n.subject) && 'new-territory'].filter(Boolean).join(' ');
      console.log(`   - ${n.name} [${n.subject}] ${flags} :: ${n.why} (${n.buildsOn.join(',')})`);
    }
  }
  console.log(' shared:', Object.entries(names).filter(([, v]) => v.length > 1).map(([k, v]) => `${k} -> ${v.join('+')}`).join('; ') || 'none');
}
