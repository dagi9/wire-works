@echo off
REM Wire Works CAD Build Script
REM This script builds the application using available tools

echo ========================================
echo Wire Works CAD Build System
echo ========================================

REM Check for Node.js
node --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js not found. Please install Node.js 20+
    exit /b 1
)

echo Node.js detected:
node --version

REM Check for npm (via npx)
node -e "require('child_process').exec('npx --version', (e, stdout) => console.log(stdout.trim() || 'npx not found'))" 2>nul

REM Try to run dev server with npx
echo.
echo Starting development server...
echo Open http://localhost:5173 in your browser
echo Press Ctrl+C to stop

npx vite --host 0.0.0.0 --port 5173 2>&1