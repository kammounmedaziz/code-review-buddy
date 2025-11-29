#!/bin/sh
# Run Code Review Buddy before committing

echo "🛡 Running Code Review Buddy..."
npx code-review-buddy

if [ $? -ne 0 ]; then
  echo "❌ Code Review Buddy failed. Commit aborted."
  exit 1
fi

# Allow commit if CLI succeeds
exit 0
