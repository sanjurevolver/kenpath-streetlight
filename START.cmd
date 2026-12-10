@echo off
cd /d "%~dp0"
echo Open http://localhost:3000 after the server starts.
echo Login: officer. Use the demo password configured in .env.
node --env-file-if-exists=.env server.js
pause
