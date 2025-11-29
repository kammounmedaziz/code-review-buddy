// src/history.js
// Persist review history and provide simple summaries
import fs from 'fs';
import path from 'path';

export function saveHistory(entry, file = '.code-review-buddy/history.json') {
  try {
    const full = path.resolve(process.cwd(), file);
    const dir = path.dirname(full);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const list = fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, 'utf-8')) : [];
    list.push({ ...entry, timestamp: new Date().toISOString() });
    fs.writeFileSync(full, JSON.stringify(list, null, 2));
  } catch (err) {
    // Non-fatal
    console.error('⚠️ Failed to write history:', err.message);
  }
}

export function readHistory(file = '.code-review-buddy/history.json') {
  try {
    const full = path.resolve(process.cwd(), file);
    if (!fs.existsSync(full)) return [];
    return JSON.parse(fs.readFileSync(full, 'utf-8'));
  } catch {
    return [];
  }
}

export function summarize(history = [], { window = 'weekly' } = {}) {
  const now = new Date();
  const ms = window === 'monthly' ? 30 * 24 * 3600 * 1000 : 7 * 24 * 3600 * 1000;
  const start = new Date(now.getTime() - ms);
  const slice = history.filter(h => new Date(h.timestamp) >= start);
  if (!slice.length) return { count: 0, avgScore: 0, averageScore: 0, topFiles: [] };
  const avgScore = Math.round(slice.reduce((a, h) => a + (h.score || 0), 0) / slice.length);
  const fileCounts = new Map();
  slice.forEach(h => (h.perFileSummary || []).forEach(f => {
    fileCounts.set(f.file, (fileCounts.get(f.file) || 0) + f.issueCount);
  }));
  const topFiles = Array.from(fileCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([file, count]) => ({ file, issues: count }));
  return { count: slice.length, avgScore, averageScore: avgScore, topFiles };
}
