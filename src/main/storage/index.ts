// One local folder per learning goal (FR-16, DECISION-2a74db7c). Every learner
// message is appended to chat.jsonl the moment it is sent, and app.json names
// the open goal, so reopening resumes exactly there (FR-17, NFR-2, AC-6).
//   <root>/app.json                { lastGoal }
//   <root>/<slug>/goal.json         { title, color, phase, concept, createdAt }
//   <root>/<slug>/chat.jsonl        one Message per line
//   <root>/<slug>/resources/        learner files; the only path a CLI may read
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export type Phase = 'probe' | 'plan' | 'teach' | 'final';
export interface Goal { title: string; color: string; phase: Phase; concept: number; createdAt: string }
export interface Message { role: 'learner' | 'tutor'; text: string; phase: Phase; at: string }

export const defaultRoot = join(homedir(), 'Documents', 'Master Anything');
const colors = ['#A4502E', '#5E7D6A', '#6A6A8E', '#8A6A3E', '#7A5C7A']; // docs/DESIGN.md goal dots

// Temp file + rename, so a crash mid-write never leaves half a JSON file.
function writeJson(file: string, data: unknown): void {
  writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
  renameSync(file + '.tmp', file);
}
const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

export function listGoals(root: string): { slug: string; goal: Goal }[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(root, d.name, 'goal.json')))
    .map((d) => ({ slug: d.name, goal: readJson(join(root, d.name, 'goal.json')) as Goal }))
    .sort((a, b) => a.goal.createdAt.localeCompare(b.goal.createdAt));
}

export function createGoal(root: string, title: string): string {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'goal';
  let slug = base;
  for (let n = 2; existsSync(join(root, slug)); n++) slug = `${base}-${n}`;
  const count = listGoals(root).length;
  mkdirSync(join(root, slug, 'resources'), { recursive: true });
  saveGoal(root, slug, { title, color: colors[count % colors.length], phase: 'probe', concept: 0, createdAt: new Date().toISOString() });
  setLastGoal(root, slug);
  return slug;
}

export function saveGoal(root: string, slug: string, goal: Goal): void {
  writeJson(join(root, slug, 'goal.json'), goal);
}

export function openGoal(root: string, slug: string): { goal: Goal; chat: Message[] } {
  const goal = readJson(join(root, slug, 'goal.json')) as Goal;
  const file = join(root, slug, 'chat.jsonl');
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [];
  const chat: Message[] = [];
  for (const line of lines) {
    try { if (line.trim()) chat.push(JSON.parse(line)); } catch { /* torn last line from a crash mid-append: drop it */ }
  }
  return { goal, chat };
}

// ponytail: appendFileSync survives an app crash, not a power cut; add fsync if that ever matters.
export function addMessage(root: string, slug: string, role: Message['role'], text: string): Message {
  const { phase } = readJson(join(root, slug, 'goal.json')) as Goal;
  const message: Message = { role, text, phase, at: new Date().toISOString() };
  appendFileSync(join(root, slug, 'chat.jsonl'), JSON.stringify(message) + '\n');
  setLastGoal(root, slug);
  return message;
}

export function lastGoal(root: string): string | undefined {
  const file = join(root, 'app.json');
  const slug = existsSync(file) ? (readJson(file).lastGoal as string | undefined) : undefined;
  return slug && existsSync(join(root, slug, 'goal.json')) ? slug : undefined;
}

export function setLastGoal(root: string, slug: string): void {
  mkdirSync(root, { recursive: true });
  writeJson(join(root, 'app.json'), { lastGoal: slug });
}
