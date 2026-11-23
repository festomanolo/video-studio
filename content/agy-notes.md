# Supervising Antigravity (agy): what to check every time

How I run it: the GUI (`vs gui`, Create tab, agent "Antigravity", engine "Studio scenes", mode Explainer, avatar on,
quality **Draft** first). The job API is `POST /api/jobs` with the same fields (see the example below).

## Before you run
- agy needs a Google login once: run `~/.local/bin/antigravity` in Terminal and sign in. Headless runs can't log in, so they time out after 60 s.
- agy talks to Google's servers. On a shaky connection it retries by itself (`cli.log`: "Run: attempt N failed"). Sometimes it ends with "Antigravity stopped: ERROR"
  even after it has written the file. The GUI still carries on when `project.json` is valid, so check the file rather than trusting that error.
