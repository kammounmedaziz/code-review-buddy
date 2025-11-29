// src/git.js
import { execSync } from "child_process";

/**
 * Get the staged diff from git
 * Returns a string containing the unified diff
 */
export function getStagedDiff() {
  try {
    // More reliable on Windows + Linux
    const diff = execSync("git diff --cached --unified=3", {
      encoding: "utf-8"
    });

    if (!diff || diff.trim().length === 0) {
      console.log("⚠ No staged changes found. Use `git add` first.\n");
      return "";
    }

    return diff;
  } catch (err) {
    console.error("❌ Error while running git diff:", err.message);
    return "";
  }
}

/**
 * Get the list of staged files (optional helper for future features)
 */
export function getStagedFiles() {
  try {
    const files = execSync("git diff --cached --name-only", {
      encoding: "utf-8"
    })
      .split("\n")
      .filter(x => x.trim() !== "");

    return files;
  } catch (err) {
    console.error("❌ Error while getting staged files:", err.message);
    return [];
  }
}

/**
 * Get the staged content of a specific file from the index (not workspace)
 */
export function getStagedFileContent(filePath) {
  try {
    // Use git show :path to read from the index
    const content = execSync(`git show :${filePath}`, { encoding: 'utf-8' });
    return content;
  } catch (err) {
    console.error(`❌ Error while reading staged content for ${filePath}:`, err.message);
    return '';
  }
}

/**
 * Get the staged diff for a specific file
 */
export function getStagedDiffForFile(filePath) {
  try {
    const diff = execSync(`git diff --cached -- ${filePath}` , { encoding: 'utf-8' });
    return diff;
  } catch (err) {
    console.error(`❌ Failed to get staged diff for ${filePath}:`, err.message);
    return '';
  }
}
