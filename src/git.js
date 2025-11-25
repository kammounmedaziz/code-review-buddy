import { execSync } from "child_process";

export function getStagedDiff() {
  try {
    // Use --staged instead of --cached for better Windows compatibility
    const diff = execSync("git diff --staged", { encoding: "utf-8" });

    if (!diff) {
      console.log("No staged changes found. Stage your files first.");
      process.exit(0);
    }

    return diff;
  } catch (err) {
    console.error("Error getting staged diff:", err.message);
    process.exit(1);
  }
}
