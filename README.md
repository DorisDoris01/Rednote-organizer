# Rednote Knowledge Graph

A knowledge graph dashboard for your 小红书 (Rednote) bookmarks. AI-powered categorization and knowledge extraction turns 807+ saved posts into a browsable, structured knowledge base.

## Getting Started

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Updating the Dashboard

### Step 1: Scrape new bookmarks

Log into https://www.xiaohongshu.com in Chrome, then run:

```
/scrape-rednote-favorites
```

This uses Chrome DevTools MCP to extract new bookmarks and merge them into `rednote_favorites.json`.

### Step 2: Regenerate knowledge graph

```bash
GEMINI_API_KEY=AIzaSyAyb7Aq_cqpE42PnNnf3ANh-_Ou3E1oun4 npx tsx scripts/build-knowledge-graph.ts
```

This re-categorizes all posts with Gemini AI and regenerates `data/knowledge-graph.json`. The dashboard picks up the new data automatically.
