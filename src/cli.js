#!/usr/bin/env node
import 'dotenv/config';
import chalk from "chalk";
import { execSync } from "child_process";
import { program } from "commander";
import inquirer from "inquirer";
import ora from "ora";
import { getStagedDiff } from "./git.js";
import { analyzeReview, runAIReview, runPerFileAIReview } from "./analysis.js";
import { printBoxedSummary, toJSON as formatJSON, toMarkdown, toHTML, buildPerFileSummary } from "./output.js";
import { getConfig } from "./config.js";
import { saveHistory } from "./history.js";

function applyCommitMessage(msg) {
  try {
    execSync(`git commit -m "${msg.replace(/"/g, '\\"')}"`, { stdio: "inherit" });
    console.log(chalk.green("\n✅ Commit successful!\n"));
  } catch (err) {
    console.error(chalk.red("❌ Failed to commit:"), err.message);
  }
}

/*───────────────────────────────────────────────*
 *  INTERACTIVE MODE FUNCTIONS
 *───────────────────────────────────────────────*/

/**
 * Prompt user for action on each issue
 */
export async function promptIssueResolution(issue, index, total) {
  console.log("\n" + chalk.gray("─".repeat(60)));
  console.log(chalk.cyan.bold(`\n📋 Issue ${index + 1} of ${total}`));
  console.log(chalk.gray("─".repeat(60)));
  
  const emoji = getTypeEmoji(issue.type);
  const severityColor = getSeverityColor(issue.severity);
  
  console.log(`${emoji} ${chalk.bold(issue.title)} ${severityColor(`[${issue.severity?.toUpperCase() || 'UNKNOWN'}]`)}`);
  console.log(chalk.blue("📁 ") + chalk.dim(issue.file) + chalk.blue(" : ") + chalk.dim(`line ${issue.line}`));
  console.log(chalk.magenta("💡 ") + issue.explanation);
  console.log(chalk.green("✨ ") + issue.suggestion);
  
  const answer = await inquirer.prompt([
    {
      type: 'list',
      name: 'action',
      message: 'What would you like to do with this issue?',
      choices: [
        { name: '✅ Accept this issue and proceed', value: 'accept' },
        { name: '⏭️  Mark as fix later', value: 'later' },
        { name: '🚫 Ignore this issue', value: 'ignore' }
      ],
      default: 'accept'
    }
  ]);
  
  return answer.action;
}

/**
 * Process all issues interactively
 */
export async function processIssuesInteractively(issues) {
  const accepted = [];
  const ignored = [];
  const fixLater = [];
  
  if (issues.length === 0) {
    console.log(chalk.green.bold("\n✅ No issues detected! Your code looks great.\n"));
    return { accepted, ignored, fixLater };
  }
  
  console.log(chalk.yellow.bold(`\n⚠️  Found ${issues.length} issue${issues.length > 1 ? 's' : ''} to review\n`));
  
  for (let i = 0; i < issues.length; i++) {
    const issue = issues[i];
    const action = await promptIssueResolution(issue, i, issues.length);
    
    switch (action) {
      case 'accept':
        accepted.push(issue);
        console.log(chalk.green('✅ Issue accepted\n'));
        break;
      case 'later':
        fixLater.push({ ...issue, status: 'later' });
        console.log(chalk.yellow('⏭️  Marked for later\n'));
        break;
      case 'ignore':
        ignored.push(issue);
        console.log(chalk.gray('🚫 Issue ignored\n'));
        break;
    }
  }
  
  return { accepted, ignored, fixLater };
}

/**
 * Show summary of issue processing
 */
export function showInteractiveSummary(accepted, ignored, fixLater, finalScore) {
  console.log("\n" + "═".repeat(60));
  console.log(chalk.cyan.bold("  📊 Interactive Review Summary"));
  console.log("═".repeat(60) + "\n");
  
  const scoreColor = finalScore >= 80 ? chalk.green : 
                     finalScore >= 60 ? chalk.yellow : 
                     chalk.red;
  
  console.log("🏆 " + chalk.bold("Final Quality Score: ") + scoreColor.bold(finalScore + "/100"));
  console.log();
  
  console.log(chalk.green(`✅ Accepted Issues: ${accepted.length}`));
  if (accepted.length > 0) {
    accepted.forEach((issue, i) => {
      console.log(chalk.gray(`   ${i + 1}. ${issue.title} (${issue.file}:${issue.line})`));
    });
  }
  console.log();
  
  console.log(chalk.yellow(`⏭️  Fix Later: ${fixLater.length}`));
  if (fixLater.length > 0) {
    fixLater.forEach((issue, i) => {
      console.log(chalk.gray(`   ${i + 1}. ${issue.title} (${issue.file}:${issue.line})`));
    });
  }
  console.log();
  
  console.log(chalk.gray(`🚫 Ignored Issues: ${ignored.length}`));
  if (ignored.length > 0) {
    ignored.forEach((issue, i) => {
      console.log(chalk.gray(`   ${i + 1}. ${issue.title} (${issue.file}:${issue.line})`));
    });
  }
  console.log();
  
  console.log("═".repeat(60) + "\n");
}

/**
 * Prompt user to edit commit message
 */
export async function promptCommitMessageEdit(currentMessage) {
  const answer = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'edit',
      message: `AI suggested commit: "${chalk.cyan(currentMessage)}"\n  Do you want to edit this message?`,
      default: false
    }
  ]);
  
  if (!answer.edit) {
    return currentMessage;
  }
  
  const edited = await inquirer.prompt([
    {
      type: 'input',
      name: 'message',
      message: 'Enter your commit message:',
      default: currentMessage,
      validate: (input) => {
        if (!input || input.trim().length === 0) {
          return 'Commit message cannot be empty';
        }
        if (input.length > 100) {
          return 'Commit message is too long (max 100 characters)';
        }
        return true;
      }
    }
  ]);
  
  return edited.message;
}

/**
 * Final commit confirmation
 */
export async function confirmCommit(commitMessage, issueCount) {
  console.log(chalk.cyan("\n📝 Final commit message:"));
  console.log(chalk.bold(`   "${commitMessage}"`));
  console.log();
  
  if (issueCount > 0) {
    console.log(chalk.yellow(`⚠️  Note: ${issueCount} issue${issueCount > 1 ? 's' : ''} will be tracked in this commit\n`));
  }
  
  const answer = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'proceed',
      message: 'Do you want to proceed with this commit?',
      default: true
    }
  ]);
  
  return answer.proceed;
}

/**
 * Run interactive review workflow
 */
export async function runInteractiveReview(review, options) {
  console.log(chalk.cyan.bold("\n🔄 Starting Interactive Review Mode\n"));
  
  // Step 1: Process issues interactively
  const { accepted, ignored, fixLater } = await processIssuesInteractively(review.issues);
  
  // Recalculate score based on accepted + fixLater issues only
  const activeIssues = [...accepted, ...fixLater];
  const finalScore = Math.max(
    0,
    100 - activeIssues.reduce((acc, issue) => {
      switch (issue.type) {
        case 'security': return acc + 25;
        case 'bug': return acc + 15;
        case 'performance': return acc + 10;
        case 'style': return acc + 5;
        case 'secret': return acc + 40;
        default: return acc;
      }
    }, 0)
  );
  
  // Step 2: Show summary
  showInteractiveSummary(accepted, ignored, fixLater, finalScore);
  
  // Step 3: Check score threshold
  const threshold = parseInt(process.env.REVIEW_SCORE_THRESHOLD || "0", 10);
  if (finalScore < threshold && !options.force) {
    console.log(chalk.red.bold(`❌ Final score (${finalScore}) is below threshold (${threshold})`));
    console.log(chalk.yellow("   Use --force to bypass this check\n"));
    
    const proceed = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'force',
        message: 'Do you want to force commit anyway?',
        default: false
      }
    ]);
    
    if (!proceed.force) {
      console.log(chalk.gray("\n🚫 Commit cancelled by user\n"));
      process.exit(1);
    }
  }
  
  // Step 4: Edit commit message
  const finalCommitMessage = await promptCommitMessageEdit(review.suggested_commit);
  
  // Step 5: Final confirmation
  const shouldCommit = await confirmCommit(finalCommitMessage, activeIssues.length);
  
  if (!shouldCommit) {
    console.log(chalk.gray("\n🚫 Commit cancelled by user\n"));
    process.exit(0);
  }
  
  // Step 6: Commit
  console.log(chalk.cyan("\n🚀 Committing changes...\n"));
  applyCommitMessage(finalCommitMessage);
  
  // Optional: Save issue tracking
  if (activeIssues.length > 0) {
    console.log(chalk.blue(`\n📝 ${activeIssues.length} issue${activeIssues.length > 1 ? 's' : ''} tracked:`));
    activeIssues.forEach((issue, i) => {
      const status = issue.status === 'later' ? chalk.yellow('[LATER]') : chalk.green('[ACCEPTED]');
      console.log(chalk.gray(`   ${i + 1}. ${status} ${issue.title}`));
    });
    console.log();
  }
}

export async function run(options = {}) {
  console.log(chalk.cyan.bold("\n🛠  Code Review Buddy"));
  console.log(chalk.gray("    AI-powered code review assistant\n"));

  // 1️⃣ Get staged diff with spinner
  const diffSpinner = ora('Retrieving staged changes...').start();
  let diff;
  try {
    diff = await getStagedDiff();
    if (!diff || diff.trim().length === 0) {
      diffSpinner.fail('No staged changes found');
      console.log(chalk.yellow("⚠  Use `git add` to stage your changes first.\n"));
      process.exit(1);
    }
    diffSpinner.succeed('Staged changes retrieved');
  } catch (err) {
    diffSpinner.fail('Failed to retrieve staged changes');
    console.error(chalk.red("❌ Error:"), err.message);
    process.exit(1);
  }

  // 2️⃣ Send diff to AI with spinner
  const aiSpinner = ora('Analyzing code with AI...').start();
  let review;
  try {
    // Temporarily disable auto-commit for interactive mode
    const originalArgv = process.argv;
    if (options.interactive) {
      process.argv = [...process.argv, '--no-commit'];
    }
    
    if (options.perFile) {
      review = await runPerFileAIReview(options.force);
    } else {
      review = await runAIReview(diff, options.force);
    }
    
    // Restore argv
    process.argv = originalArgv;
    aiSpinner.succeed('AI analysis complete');
  } catch (err) {
    aiSpinner.fail('AI analysis failed');
    console.error(chalk.red("\n❌ Error while contacting AI:"), err.message);
    if (options.debug) {
      console.error(chalk.gray("\n" + err.stack));
    }
    process.exit(1);
  }

  // 3️⃣ Process results with spinner
  const analysisSpinner = ora('Processing review results...').start();
  try {
    analysisSpinner.succeed('Analysis complete');
    
    // Choose between interactive and non-interactive mode
    if (options.interactive) {
      await runInteractiveReview(review, options);
    } else {
      // Non-interactive mode: output per user-configured format
      const config = getConfig();
      const format = (options.format || config.output?.format || 'box').toLowerCase();
      const outFile = options.out || config.output?.outFile || '';
      const perFile = Array.isArray(review.perFileReviews)
        ? review.perFileReviews.map(r => ({ file: r.file, score: r.score, issueCount: (r.issues || []).length }))
        : buildPerFileSummary(review.issues);

      if (format === 'json') {
        const text = formatJSON(review, perFile);
        if (outFile) {
          const fs = await import('fs');
          fs.writeFileSync(outFile, text);
          console.log(chalk.green(`\n💾 JSON report saved to ${outFile}\n`));
        } else {
          console.log(text);
        }
      } else if (format === 'markdown' || format === 'md') {
        const text = toMarkdown(review, perFile);
        if (outFile) {
          const fs = await import('fs');
          fs.writeFileSync(outFile, text);
          console.log(chalk.green(`\n💾 Markdown report saved to ${outFile}\n`));
        } else {
          console.log(text);
        }
      } else if (format === 'html') {
        const html = toHTML(review, perFile);
        const target = outFile || 'code-review-report.html';
        const fs = await import('fs');
        fs.writeFileSync(target, html);
        console.log(chalk.green(`\n💾 HTML report saved to ${target}\n`));
      } else {
        // default boxed summary + detailed results
        printBoxedSummary(review, perFile);
        printResults(review, options);
      }
      
      // Auto-commit if not disabled
      if (!process.argv.includes('--no-commit')) {
        console.log(chalk.cyan("💡 Applying AI-suggested commit message...\n"));
        applyCommitMessage(review.suggested_commit);
      }

      // Save history unless disabled
      const historyEnabled = options.history !== false && (getConfig().history?.enabled !== false);
      if (historyEnabled) {
        saveHistory({
          score: review.score,
          suggested_commit: review.suggested_commit,
          issues: review.issues?.length || 0,
          perFileSummary: perFile
        }, getConfig().history?.file);
      }
    }
  } catch (err) {
    analysisSpinner.fail('Failed to process results');
    console.error(chalk.red("❌ Error:"), err.message);
    process.exit(1);
  }
}

/*───────────────────────────────────────────────*
 *  FORMATTED, COLORED OUTPUT
 *───────────────────────────────────────────────*/
function getSeverityColor(severity) {
  switch (severity) {
    case 'critical': return chalk.red.bold;
    case 'high': return chalk.red;
    case 'medium': return chalk.yellow;
    case 'low': return chalk.blue;
    default: return chalk.gray;
  }
}

function getTypeEmoji(type) {
  switch (type) {
    case 'security': return '🔒';
    case 'bug': return '🐛';
    case 'performance': return '⚡';
    case 'style': return '🎨';
    case 'maintainability': return '🔧';
    case 'secret': return '🔑';
    default: return '📋';
  }
}

function printResults(result, options = {}) {
  console.log("\n" + "═".repeat(60));
  console.log(chalk.cyan.bold("  📊 Code Review Results"));
  console.log("═".repeat(60) + "\n");

  // Score display with color coding
  const scoreColor = result.score >= 80 ? chalk.green : 
                     result.score >= 60 ? chalk.yellow : 
                     chalk.red;
  
  console.log("🏆 " + chalk.bold("Quality Score: ") + scoreColor.bold(result.score + "/100"));
  console.log("📌 " + chalk.bold("Suggested Commit: ") + chalk.cyan(result.suggested_commit));
  
  const threshold = parseInt(process.env.REVIEW_SCORE_THRESHOLD || "0", 10);
  if (threshold > 0) {
    console.log("⚙️  " + chalk.gray(`Threshold: ${threshold}/100`));
  }
  
  console.log();

  if (!result.issues || result.issues.length === 0) {
    console.log(chalk.green.bold("✅ No issues detected! Your code looks great.\n"));
    console.log("═".repeat(60) + "\n");
    return;
  }

  // Issue summary by type
  const issuesByType = {};
  result.issues.forEach(issue => {
    issuesByType[issue.type] = (issuesByType[issue.type] || 0) + 1;
  });

  console.log(chalk.yellow.bold(`⚠  ${result.issues.length} Issue${result.issues.length > 1 ? 's' : ''} Found`));
  console.log(chalk.gray("   Summary: ") + Object.entries(issuesByType)
    .map(([type, count]) => `${getTypeEmoji(type)} ${count} ${type}`)
    .join(", "));
  console.log();

  // Detailed issues
  result.issues.forEach((issue, i) => {
    const severityColor = getSeverityColor(issue.severity);
    const emoji = getTypeEmoji(issue.type);
    
    console.log(chalk.gray("─".repeat(60)));
    console.log(`${emoji} ${chalk.bold(issue.title)} ${severityColor(`[${issue.severity?.toUpperCase() || 'UNKNOWN'}]`)}`);
    console.log(chalk.blue("   📁 ") + chalk.dim(issue.file) + chalk.blue(" : ") + chalk.dim(`line ${issue.line}`));
    console.log(chalk.magenta("   💡 ") + issue.explanation);
    console.log(chalk.green("   ✨ ") + issue.suggestion);
    console.log();
  });

  console.log("═".repeat(60) + "\n");
  
  // Warning if below threshold
  if (result.score < threshold && !options.force) {
    console.log(chalk.red.bold("❌ Quality score is below threshold!"));
    console.log(chalk.yellow("   Use --force to commit anyway.\n"));
  }
}

/*───────────────────────────────────────────────*/
// CLI Setup
program
  .name('code-review-buddy')
  .description('AI-powered code review for staged Git changes')
  .version('0.1.0')
  .option('-i, --interactive', 'Enable interactive mode with prompts for each issue (default: true)')
  .option('--no-interactive', 'Disable interactive mode and auto-commit')
  .option('-f, --force', 'Force commit even if score is below threshold')
  .option('-d, --debug', 'Enable debug logging')
  .option('--no-commit', 'Skip automatic commit (in non-interactive mode)')
  .option('-F, --format <format>', 'Output format: box|json|markdown|html')
  .option('-o, --out <file>', 'Output file path for reports')
  .option('-p, --per-file', 'Analyze each staged file individually (per-file AI)')
  .option('--no-history', 'Disable writing to review history')
  .parse(process.argv);

const options = program.opts();

// Avoid auto-running during tests (Jest sets JEST_WORKER_ID)
if (!process.env.JEST_WORKER_ID) {
  run(options);
}
