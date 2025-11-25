#!/usr/bin/env node

import dotenv from "dotenv";
dotenv.config();

import chalk from "chalk";
import boxen from "boxen";
import { getStagedDiff } from "./git.js"; // helper file or inline
import { reviewDiffWithAI } from "./reviewer.js";
import { analyzeReview } from "./analysis.js";

async function main() {
  console.log(chalk.blueBright("🛠 Code Review Buddy: analyzing staged changes...\n"));

  const diff = getStagedDiff();

  const aiResponse = await reviewDiffWithAI(diff);
  const { issues, suggested_commit, score } = analyzeReview(aiResponse);

  console.log(boxen(
    chalk.greenBright(`Suggested Commit: ${suggested_commit}\nScore: ${score}`),
    { padding: 1, borderColor: "green", margin: 1 }
  ));

  if (issues.length === 0) {
    console.log(chalk.green("✅ No issues detected!"));
  } else {
    console.log(chalk.yellow(`⚠ Found ${issues.length} issue(s):`));
    for (const i of issues) {
      console.log(chalk.yellow(`\n[${i.type.toUpperCase()}] ${i.file}:${i.line}`));
      console.log(chalk.white(`Title: ${i.title}`));
      console.log(chalk.gray(`Explanation: ${i.explanation}`));
      console.log(chalk.cyan(`Suggestion: ${i.suggestion}`));
    }
  }
}

main();
