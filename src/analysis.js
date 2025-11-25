// src/analysis.js

export function analyzeReview(aiResponse) {
  // aiResponse may include raw duplicate issues
  let issues = aiResponse.issues || [];

  // Deduplicate by file + line + title
  const seen = new Set();
  issues = issues.filter(issue => {
    const key = `${issue.file}-${issue.line}-${issue.title}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Optional: remove incomplete issues
  issues = issues.filter(issue => issue.file && issue.line && issue.title);

  const suggested_commit = aiResponse.suggested_commit || "chore: update";

  const score =
    typeof aiResponse.score === "number" ? aiResponse.score : scoreFromIssues(issues);

  return { issues, suggested_commit, score };
}

function scoreFromIssues(issues) {
  let score = 100;
  for (const i of issues) {
    switch (i.type) {
      case "security": score -= 25; break;
      case "bug": score -= 15; break;
      case "performance": score -= 10; break;
      case "style": score -= 5; break;
      case "secret": score -= 40; break;
      default: score -= 5;
    }
  }
  if (score < 0) score = 0;
  return score;
}
