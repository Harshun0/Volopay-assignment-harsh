# TutorBridge

Claude drafts the lesson and quiz. A tutor reviews, edits and publishes them.
Students see a live, auto-graded class page. **No AI runs inside this app** —
grading is a plain index comparison, not a model call.

## Run locally

```bash
npm install
npm start
```

Opens on http://localhost:3000

- Landing page: `/`
- Tutor dashboard: `/dashboard.html`
- Student page for a class: `/class.html?id=<class_id>`
- MCP endpoint (for Claude): `/mcp`

## Connect Claude

In Claude (claude.ai → Settings → Connectors → Add custom connector, or in
Claude Desktop/Code as a remote MCP server), add:

```
<your deployed URL>/mcp
```

Then in a chat: *"Using TutorBridge, draft a lesson on photosynthesis for
Grade 7 Biology, with a 5-question quiz."* It lands as a draft in the
dashboard — open it, edit anything, hit Publish.

## MCP tools exposed

- `list_classes` — see existing classes
- `list_lessons` — see lessons already drafted in a class
- `create_lesson` — draft a new lesson (creates the class if needed)
- `update_lesson` — revise a draft's content
- `create_quiz` — attach a multiple-choice quiz to a lesson

## Deploying

Any Node host works (Render, Railway, Fly.io). This uses a local SQLite file
(`tutorbridge.db`), so pick a host with a persistent disk for the service —
otherwise data resets on restart.
