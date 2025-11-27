import chalk from "chalk";

function printResults(result) {
  console.log("\n🛠 " + chalk.cyan.bold("Code Review Buddy Results"));
  console.log(chalk.gray("──────────────────────────────────────────\n"));

  console.log("📌 " + chalk.green("Suggested Commit: ") + result.suggested_commit);
  console.log("🏆 " + chalk.yellow("Score: ") + result.score + "\n");

  if (!result.issues || result.issues.length === 0) {
    console.log(chalk.green("✅ No issues detected!\n"));
    return;
  }

  console.log(chalk.red.bold("⚠ Issues Found:\n"));

  result.issues.forEach((issue, i) => {
    console.log(
      `${i + 1}. ${chalk.red("•")} ${chalk.bold(issue.title)}`
    );
    console.log("   " + chalk.blue("File: ") + issue.file);
    console.log("   " + chalk.blue("Line: ") + issue.line);
    console.log("   " + chalk.magenta("Explanation: ") + issue.explanation);
    console.log("   " + chalk.green("Suggestion: ") + issue.suggestion + "\n");
  });

  console.log(chalk.gray("──────────────────────────────────────────\n"));
}
