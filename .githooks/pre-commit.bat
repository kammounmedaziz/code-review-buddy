@echo off
REM Run Code Review Buddy before committing

echo 🛡 Running Code Review Buddy...
call code-review-buddy.bat

IF %ERRORLEVEL% NEQ 0 (
    echo ❌ Code Review Buddy failed. Commit aborted.
    exit 1
)

REM Allow commit if CLI succeeds
exit 0