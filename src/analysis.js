// src/analysis.js
import 'dotenv/config';
import { execSync } from "child_process";
import { reviewDiffWithAI } from './reviewer.js';
import { getStagedFiles, getStagedFileContent, getStagedDiffForFile } from './git.js';
import { detectSecretsInContent } from './utils/secrets.js';
import { getConfig, isIgnored } from './config.js';

// Minimum acceptable score from .env
const MIN_SCORE = parseInt(process.env.REVIEW_SCORE_THRESHOLD || "0", 10);

/**
 * Ask the AI to analyze the diff, merge with secret detection, apply scoring
 */
export async function runAIReview(diff, forceCommit = false) {
  // Use unified AI interface
  const aiRaw = await reviewDiffWithAI(diff, { model: process.env.AI_MODEL });

  let text;
  if (aiRaw && typeof aiRaw === 'object' && (aiRaw.issues || aiRaw.suggested_commit || aiRaw.score != null)) {
    text = JSON.stringify(aiRaw);
  } else if (typeof aiRaw === 'string') {
    text = aiRaw;
  } else if (aiRaw && aiRaw.raw) {
    text = aiRaw.raw;
  } else {
    text = JSON.stringify({ issues: [], suggested_commit: 'chore: update', score: 100 });
  }

  // Debug logging
  if (process.env.DEBUG === 'true' || process.argv.includes('--debug')) {
    console.log('\n🔍 [DEBUG] Raw AI Response:');
    console.log('─'.repeat(60));
    console.log(text);
    console.log('─'.repeat(60) + '\n');
  }

  // Extract the first {...} block and strip code fences
  text = (text || '').replace(/```json|```/g, '').trim();
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    console.error("❌ AI returned invalid JSON:", text);
    throw new Error("AI response does not contain valid JSON");
  }

  let json;
  try {
    json = JSON.parse(jsonMatch[0]);
  } catch (err) {
    console.error("❌ Error parsing AI JSON:", jsonMatch[0]);
    throw err;
  }

  // Load config and filter ignored files
  const config = getConfig();
  const filtered = {
    ...json,
    issues: (Array.isArray(json.issues) ? json.issues : []).filter(i => !isIgnored(i.file || '', config.ignore))
  };

  // Secret detection on staged files
  try {
    const files = getStagedFiles();
    const secretIssues = [];
    for (const f of files) {
      if (isIgnored(f, config.ignore)) continue;
      const content = getStagedFileContent(f);
      secretIssues.push(...detectSecretsInContent(content, f));
    }
    filtered.issues = [...filtered.issues, ...secretIssues];
  } catch (err) {
    console.error('⚠️ Secret detection failed:', err.message);
  }

  const result = analyzeReview(filtered, config.scoring);

  // Enforce score threshold
  if (!forceCommit && result.score < MIN_SCORE) {
    console.error(
      `❌ Commit blocked: AI score ${result.score} is below threshold of ${MIN_SCORE}.`
    );
    console.error(`   Use --force flag to commit anyway.\n`);
    process.exit(1);
  }

  if (forceCommit && result.score < MIN_SCORE) {
    console.log(`⚠️  Warning: Score ${result.score} is below threshold of ${MIN_SCORE}, but proceeding due to --force flag.\n`);
  }

  // Optional: apply suggested commit message automatically
  if (!process.argv.includes('--no-commit')) {
    applyCommitMessage(result.suggested_commit);
  }

  return result;
};

/**
 * Deduplicate issues and compute score (supports custom penalties)
 */
export function analyzeReview(input = {}, penalties) {
  const issues = Array.isArray(input.issues) ? input.issues : [];

  const completeIssues = issues.filter(
    i => i && i.file && i.line != null && i.title
  );

  const seen = new Set();
  const uniqueIssues = completeIssues.filter(issue => {
    const key = `${issue.file}-${issue.line}-${issue.title}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const p = penalties || { security: 25, bug: 15, performance: 10, style: 5, secret: 40, maintainability: 5, other: 5 };
  const score = Math.max(
    0,
    100 - uniqueIssues.reduce((acc, issue) => {
      switch (issue.type) {
        case 'security': return acc + (p.security || 25);
        case 'bug': return acc + (p.bug || 15);
        case 'performance': return acc + (p.performance || 10);
        case 'style': return acc + (p.style || 5);
        case 'secret': return acc + (p.secret || 40);
        case 'maintainability': return acc + (p.maintainability || 5);
        default: return acc + (p.other || 0);
      }
    }, 0)
  );

  return {
    issues: uniqueIssues,
    suggested_commit: input.suggested_commit || "chore: update",
    score
  };
}

function applyCommitMessage(msg) {
  try {
    execSync(`git commit --amend -m "${msg}" --no-edit`, { stdio: "inherit" });
  } catch (err) {
    console.error("❌ Failed to apply AI commit message:", err.message);
  }
}

// Helper: parse raw or fenced JSON into JS object
function parseAITextToJson(text) {
  const cleaned = (text || '').replace(/```json|```/g, '').trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('AI response does not contain valid JSON');
  return JSON.parse(match[0]);
}

/**
 * Run per-file AI analysis and aggregate results.
 * Returns the same shape as runAIReview, plus perFileReviews.
 */
export async function runPerFileAIReview(forceCommit = false) {
  const config = getConfig();
  const files = getStagedFiles();
  const perFileReviews = [];
  let allIssues = [];

  for (const f of files) {
    if (isIgnored(f, config.ignore)) continue;
    const diff = getStagedDiffForFile(f);
    if (!diff || !diff.trim()) continue;

    try {
      const aiRaw = await reviewDiffWithAI(diff, { model: process.env.AI_MODEL });
      let json;
      if (aiRaw && typeof aiRaw === 'object' && (aiRaw.issues || aiRaw.suggested_commit || aiRaw.score != null)) {
        json = aiRaw;
      } else if (typeof aiRaw === 'string' || (aiRaw && aiRaw.raw)) {
        json = parseAITextToJson(typeof aiRaw === 'string' ? aiRaw : aiRaw.raw);
      } else {
        json = { issues: [], suggested_commit: 'chore: update', score: 100 };
      }

      // Filter ignore, add secrets for this file
      const content = getStagedFileContent(f);
      const secretIssues = detectSecretsInContent(content, f);
      const issues = (Array.isArray(json.issues) ? json.issues : [])
        .filter(i => !isIgnored(i.file || '', config.ignore));
      const mergedIssues = [...issues, ...secretIssues];

      const perFileResult = analyzeReview({ issues: mergedIssues, suggested_commit: json.suggested_commit }, config.scoring);
      perFileReviews.push({ file: f, ...perFileResult });
      allIssues = allIssues.concat(mergedIssues);
    } catch (err) {
      console.error(`⚠️ Per-file analysis failed for ${f}:`, err.message);
    }
  }

  // Aggregate final
  const overall = analyzeReview({ issues: allIssues }, config.scoring);

  // Enforce score threshold
  if (!forceCommit && overall.score < MIN_SCORE) {
    console.error(`❌ Commit blocked: AI score ${overall.score} is below threshold of ${MIN_SCORE}.`);
    console.error(`   Use --force flag to commit anyway.\n`);
    process.exit(1);
  }

  if (forceCommit && overall.score < MIN_SCORE) {
    console.log(`⚠️  Warning: Score ${overall.score} is below threshold of ${MIN_SCORE}, but proceeding due to --force flag.\n`);
  }

  if (!process.argv.includes('--no-commit')) {
    applyCommitMessage(overall.suggested_commit);
  }

  return { ...overall, perFileReviews };
}
