// One local folder per learning goal (FR-16, DECISION-2a74db7c). Every learner
// message is appended to chat.jsonl the moment it is sent, and app.json names
// the open goal, so reopening resumes exactly there (FR-17, NFR-2, AC-6).
//   <root>/app.json                { lastGoal, cli, cliPath }
//   <root>/knowledge.json          concepts kept from deleted goals (src/main/knowledge)
//   <root>/<slug>/goal.json         { title, name?, color, phase, createdAt }
//   <root>/<slug>/chat.jsonl        one Message per line
//   <root>/<slug>/resources/        learner files; read by the app only, never by a CLI
//   <root>/<slug>/docs.json         their text as passages (src/main/docs)
//   <root>/<slug>/probe.json        probe questions and answers (src/main/probe)
//   <root>/<slug>/plan.md           the plan; ticked boxes are the only progress record
//   <root>/<slug>/teaching.md       the learner's teaching preferences (src/main/teach)
//   <root>/<slug>/images/           web images the tutor showed, saved once (src/main/teach)
//   <root>/<slug>/final/            final challenge attempts and goal reports (src/main/final)
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Choice, Cli } from '../cli/index.ts';

// 'final' was the final challenge, replaced by TeachBack (owner, 2026-12-18): old messages keep it,
// and a goal still in it moves to 'teachback' when read (readGoal).
export type Phase = 'probe' | 'plan' | 'teach' | 'teachback' | 'final';
// title: the goal every model call is about. name: the learner's own label for it in the window.
export interface Goal { title: string; name?: string; color: string; phase: Phase; createdAt: string }
export const label = (g: Goal) => g.name || g.title;
// concept: the plan index a teach message belongs to, so each call gets only that concept's chat (FR-14).
// answer: how a teach reply marked the learner's answer (right, wrong, skip, none).
// In TeachBack, concept is the round's index, attempt the TeachBack number, and hint the hint's number
// in a row (the old final challenge used concept for its question and attempt for the challenge).
// sure: how sure the learner said they were of a lesson answer (Guessing, Unsure, Fairly sure, Certain), when they said.
export interface Message { role: 'learner' | 'tutor'; text: string; phase: Phase; at: string; concept?: number; answer?: string; attempt?: number; sure?: string; part?: number; hint?: number }

// MA_ROOT: another data folder, for development and the README screenshots.
export const defaultRoot = process.env.MA_ROOT || join(homedir(), 'Documents', 'Orbit');
// The folder the app used while it was called Master Anything (up to v0.8).
export const oldRoot = join(homedir(), 'Documents', 'Master Anything');

// Orbit was called Master Anything: move its goals, Atlas and settings into the new
// folder, once. Nothing is overwritten: an entry already in the new folder stays, and so does the
// old one, so the old folder goes only once it is empty. app.json is merged, the new one's
// settings first (the install writes the CLI there before the app first opens).
export function carryOver(root: string, old: string): void {
  if (!existsSync(old) || old === root) return;
  mkdirSync(root, { recursive: true });
  for (const name of readdirSync(old)) {
    const from = join(old, name), to = join(root, name);
    if (name === 'app.json' && existsSync(to)) {
      writeJson(to, { ...readJson(from), ...readJson(to) });
      renameSync(from, join(root, '.app-from-master-anything.json')); // kept, not deleted
    } else if (!existsSync(to)) renameSync(from, to);
  }
  if (!readdirSync(old).length) rmdirSync(old);
}
const colors = ['#A4502E', '#5E7D6A', '#6A6A8E', '#8A6A3E', '#7A5C7A']; // docs/DESIGN.md goal dots

// Temp file + rename, so a crash mid-write never leaves half a JSON file.
export function writeJson(file: string, data: unknown): void {
  writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
  renameSync(file + '.tmp', file);
}
export const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

// A goal's goal.json. A goal left in the old final challenge moves to TeachBack, once.
function readGoal(root: string, slug: string): Goal {
  const file = join(root, slug, 'goal.json');
  const goal = readJson(file) as Goal;
  if (goal.phase !== 'final') return goal;
  const moved = { ...goal, phase: 'teachback' as const };
  writeJson(file, moved);
  return moved;
}

export function listGoals(root: string): { slug: string; goal: Goal }[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(root, d.name, 'goal.json')))
    .map((d) => ({ slug: d.name, goal: readGoal(root, d.name) }))
    .sort((a, b) => a.goal.createdAt.localeCompare(b.goal.createdAt));
}

export function createGoal(root: string, title: string): string {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'goal';
  let slug = base;
  for (let n = 2; existsSync(join(root, slug)); n++) slug = `${base}-${n}`;
  const used = listGoals(root).map((g) => g.goal.color); // a deleted goal's color is free again
  mkdirSync(join(root, slug, 'resources'), { recursive: true });
  saveGoal(root, slug, { title, color: colors.find((c) => !used.includes(c)) ?? colors[used.length % colors.length],
    phase: 'probe', createdAt: new Date().toISOString() });
  setLastGoal(root, slug);
  return slug;
}

export function saveGoal(root: string, slug: string, goal: Goal): void {
  writeJson(join(root, slug, 'goal.json'), goal);
}

// The window names goals by slug: refuse anything that is not one of the goal folders.
export function goalDir(root: string, slug: string): string {
  if (!listGoals(root).some((g) => g.slug === slug)) throw new Error('That goal is not there any more.');
  return join(root, slug);
}

// Rename changes only the label; an empty name, or the goal itself, goes back to the goal.
export function renameGoal(root: string, slug: string, name: string): void {
  const goal = readJson(join(goalDir(root, slug), 'goal.json')) as Goal;
  const n = String(name).replace(/\s+/g, ' ').trim().slice(0, 120);
  saveGoal(root, slug, { ...goal, name: n && n !== goal.title ? n : undefined });
}

export function openGoal(root: string, slug: string): { goal: Goal; chat: Message[] } {
  const goal = readGoal(root, slug);
  const file = join(root, slug, 'chat.jsonl');
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [];
  const chat: Message[] = [];
  for (const line of lines) {
    try { if (line.trim()) chat.push(JSON.parse(line)); } catch { /* torn last line from a crash mid-append: drop it */ }
  }
  return { goal, chat };
}

// ponytail: appendFileSync survives an app crash, not a power cut; add fsync if that ever matters.
export function addMessage(root: string, slug: string, role: Message['role'], text: string, concept?: number, answer?: string, attempt?: number, sure?: string, part?: number, hint?: number): Message {
  const { phase } = readGoal(root, slug);
  const message: Message = { role, text, phase, at: new Date().toISOString(),
    ...(concept === undefined ? {} : { concept }), ...(answer === undefined ? {} : { answer }), ...(attempt === undefined ? {} : { attempt }), ...(sure === undefined ? {} : { sure }), ...(part ? { part } : {}), ...(hint ? { hint } : {}) };
  appendFileSync(join(root, slug, 'chat.jsonl'), JSON.stringify(message) + '\n');
  setLastGoal(root, slug);
  return message;
}

const app = (root: string) => (existsSync(join(root, 'app.json')) ? readJson(join(root, 'app.json')) : {});

export function lastGoal(root: string): string | undefined {
  const slug = app(root).lastGoal as string | undefined;
  return slug && existsSync(join(root, slug, 'goal.json')) ? slug : undefined;
}

export function setLastGoal(root: string, slug: string): void {
  mkdirSync(root, { recursive: true });
  writeJson(join(root, 'app.json'), { ...app(root), lastGoal: slug });
}

// The CLI the install connected (FR-2, written by T6); Claude Code until then.
export const appCli = (root: string): Cli => app(root).cli ?? 'claude';
// macOS only: the CLI's full path, since an app opened from the Dock gets a bare PATH (INSTALL.md).
export const appCliPath = (root: string): string | undefined => app(root).cliPath || undefined;
// The model and thinking level picked in Settings; empty means the CLI's default.
// light: the model for light jobs (reading pictures, outlines, the plan); 'same' = the main model, unset = the CLI's suggestion.
export const appChoice = (root: string): Choice => ({ model: app(root).model || undefined, effort: app(root).effort || undefined, light: app(root).light || undefined });
export function saveSettings(root: string, s: { cli: Cli; cliPath?: string } & Choice): void {
  mkdirSync(root, { recursive: true });
  const { cliPath, ...rest } = app(root);
  writeJson(join(root, 'app.json'), { ...rest, cli: s.cli, ...(s.cliPath ? { cliPath: s.cliPath } : {}), model: s.model ?? '', effort: s.effort ?? '', light: s.light ?? '' });
}
