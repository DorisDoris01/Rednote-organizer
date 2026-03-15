# Rednote Organizer

## Project Overview
Knowledge graph app for 小红书 (Rednote) bookmarks. Scrapes favorites, uses Gemini AI to categorize and extract knowledge, displays as progressive-disclosure UI.

## Key Commands
- `npm run dev` — Start Next.js dev server at localhost:3000
- `GEMINI_API_KEY=... npx tsx scripts/build-knowledge-graph.ts` — Regenerate knowledge graph from rednote_favorites.json

## Skills

### /scrape-rednote-favorites
Scrape Rednote favorites using Chrome DevTools MCP. User must be logged into xiaohongshu.com in Chrome first. See `.claude/skills/scrape-rednote-favorites.md` for full instructions.

### /rebuild-graph
Regenerate the knowledge graph from rednote_favorites.json using Gemini API. Requires GEMINI_API_KEY env var. Run: `GEMINI_API_KEY=... npx tsx scripts/build-knowledge-graph.ts`
