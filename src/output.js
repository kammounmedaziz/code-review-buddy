// src/output.js
// Output helpers: boxed summary, JSON, Markdown, HTML
import boxen from 'boxen';
import chalk from 'chalk';

export function printBoxedSummary(review, perFileSummary = [], options = {}) {
  const { score, suggested_commit, issues = [] } = review || {};
  const counts = countBySeverity(issues);
  const lines = [];
  lines.push(`${chalk.bold('Final Score:')} ${score}/100`);
  lines.push(`${chalk.bold('Issues:')} ${issues.length}`);
  if (suggested_commit) lines.push(`${chalk.bold('Commit:')} ${chalk.cyan(suggested_commit)}`);
  if (issues.length) lines.push(`${chalk.bold('Severities:')} ${formatSeverityCounts(counts)}`);
  if (perFileSummary.length) {
    lines.push('');
    lines.push(chalk.bold('Per-file:'));
    perFileSummary.slice(0, 10).forEach(({ file, score, issueCount }) => {
      lines.push(`- ${file}: ${score}/100 (${issueCount} issues)`);
    });
    if (perFileSummary.length > 10) lines.push(`… and ${perFileSummary.length - 10} more files`);
  }

  const content = lines.join('\n');
  const box = boxen(content, {
    padding: 1,
    margin: 1,
    borderStyle: 'round',
    borderColor: score >= 80 ? 'green' : score >= 60 ? 'yellow' : 'red'
  });
  console.log(box);
}

function countBySeverity(issues) {
  const acc = { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 };
  issues.forEach(i => {
    const s = (i.severity || 'unknown').toLowerCase();
    if (acc[s] == null) acc.unknown++;
    else acc[s]++;
  });
  return acc;
}

function formatSeverityCounts(c) {
  const parts = [];
  if (c.critical) parts.push(`🛑 ${c.critical} critical`);
  if (c.high) parts.push(`🔴 ${c.high} high`);
  if (c.medium) parts.push(`🟠 ${c.medium} medium`);
  if (c.low) parts.push(`🟡 ${c.low} low`);
  if (c.unknown) parts.push(`⚪ ${c.unknown} unknown`);
  return parts.join(', ');
}

export function toJSON(review, perFileSummary = []) {
  return JSON.stringify({ ...review, perFileSummary }, null, 2);
}

export function toMarkdown(review, perFileSummary = []) {
  const { score, suggested_commit, issues = [] } = review || {};
  const counts = countBySeverity(issues);
  const lines = [];
  lines.push(`# Code Review Summary`);
  lines.push(`\n- **Final Score:** ${score}/100`);
  lines.push(`- **Issues:** ${issues.length}`);
  if (suggested_commit) lines.push(`- **Commit:** \
\`${suggested_commit}\``);
  lines.push(`- **Severities:** ${formatSeverityCounts(counts)}`);
  if (perFileSummary.length) {
    lines.push(`\n## Per-file`);
    perFileSummary.forEach(({ file, score, issueCount }) => {
      lines.push(`- \`${file}\`: ${score}/100 (${issueCount} issues)`);
    });
  }
  if (issues.length) {
    lines.push(`\n## Issues`);
    issues.forEach((i, idx) => {
      lines.push(`\n### ${idx + 1}. ${i.title} [${i.severity || 'unknown'}]`);
      lines.push(`- File: \`${i.file}:${i.line}\``);
      lines.push(`- Type: \`${i.type}\``);
      lines.push(`- Explanation: ${i.explanation}`);
      lines.push(`- Suggestion: ${i.suggestion}`);
    });
  }
  return lines.join('\n');
}

export function toHTML(review, perFileSummary = []) {
  let md = toMarkdown(review, perFileSummary);
  // Headings first (before newline replacement)
  md = md
    .replace(/^### (.*)$/gm, '<h3>$1</h3>')
    .replace(/^## (.*)$/gm, '<h2>$1</h2>')
    .replace(/^# (.*)$/gm, '<h1>$1</h1>');
  // Inline code, list items, then newlines
  md = md
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/^\- (.*)$/gm, '<li>$1</li>')
    .replace(/\n/g, '<br/>');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Code Review Buddy Report</title></head><body>${md}</body></html>`;
}

/**
 * Build per-file summary based on issues array
 */
export function buildPerFileSummary(issues = [], penalties = defaultPenalties()) {
  const byFile = new Map();
  issues.forEach(i => {
    if (!i.file) return;
    if (!byFile.has(i.file)) byFile.set(i.file, []);
    byFile.get(i.file).push(i);
  });
  const list = Array.from(byFile.entries()).map(([file, items]) => ({
    file,
    issueCount: items.length,
    score: Math.max(0, 100 - items.reduce((acc, issue) => acc + (penalties[issue.type] || 0), 0))
  }));
  list.sort((a, b) => a.score - b.score);
  return list;
}

export function defaultPenalties() {
  return { security: 25, bug: 15, performance: 10, style: 5, secret: 40, maintainability: 5, other: 5 };
}
