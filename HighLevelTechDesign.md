# Tech Design: Rednote Knowledge Graph

## Architecture Overview

```
rednote_favorites.json (807 scraped posts)
        │
        ▼
scripts/build-knowledge-graph.ts  ←── Gemini 2.5 Flash API
        │
        ▼
data/knowledge-graph.json (220 nodes, 257 links)
        │
        ▼
src/app/page.tsx (Next.js client component)
        │
        ▼
Browser (static SPA, no server needed at runtime)
```

## Data Pipeline (3-pass AI extraction)

**Pass 0 — Discover Topics**: Send all 807 titles to Gemini, ask it to identify 8-15 natural topic clusters.

*Why*: Letting the AI discover topics (rather than hardcoding categories) means the taxonomy adapts to whatever you actually bookmark. If you start saving 50 posts about cats tomorrow, it'll create a cat topic automatically on the next run.

**Pass 1 — Categorize (batches of 100)**: For each batch, send titles + the topic list, ask Gemini to map each noteId → topicId.

*Why batches of 100*: The original approach sent all 807 posts and asked Gemini to return noteIds grouped by topic. This produced ~84KB of JSON output that hit the token limit and hallucinated (repeating the same noteId). By flipping the format to `{noteId: topicId}` in small batches, each response is compact (~3KB) and reliable. 100 posts per batch balances speed (only 9 API calls) vs output size.

**Pass 2 — Extract Knowledge**: For each topic, send its posts and ask Gemini to generate subtopics → concepts with synthesized summaries + source noteIds.

*Why per-topic, not all at once*: Each topic needs deep analysis — the prompt asks for multi-sentence knowledge summaries, not just labels. Doing this per-topic keeps the context focused and the output structured. It also means if one topic fails, others still succeed (progress is saved after each topic).

## Data Model: Graph, not Table

```json
{
  "nodes": [
    { "id": "climbing", "type": "topic", "label": "攀岩", "count": 28, "summary": "..." },
    { "id": "climbing-technique", "type": "subtopic", "label": "攀岩技巧", "summary": "..." },
    { "id": "climbing-technique-footwork", "type": "concept", "label": "脚法", "summary": "...", "sources": ["noteId1"] }
  ],
  "links": [
    { "source": "root", "target": "climbing" },
    { "source": "climbing", "target": "climbing-technique" },
    { "source": "climbing", "target": "fitness-wellness" }
  ]
}
```

*Why a graph instead of nested JSON or a flat table*:
- **Cross-topic connections** (climbing ↔ fitness) are first-class. A nested tree can't represent these without duplication.
- **Uniform traversal** — `getChildren(parentId)` works the same way at every level. The UI code doesn't need to know if it's traversing topic→subtopic or subtopic→concept.
- **Extensible** — adding a new relationship type (e.g., "prerequisite") is just a new link, no schema change.

## Frontend: Progressive Disclosure, not Force Graph

The first attempt used `react-force-graph-2d` to render all 220 nodes at once. It was unreadable — nodes overlapped, labels collided, and the giant "我的收藏" root dominated the center.

*Why progressive disclosure instead*:
- **Information density** — a 14-topic grid is scannable in 2 seconds. A 220-node graph is not.
- **Mobile-friendly** — card layouts work on phones; force-directed graphs need mouse hover/zoom.
- **No extra dependencies** — pure React + Tailwind, no canvas/WebGL rendering.

The flow: **Topic Grid → Topic Detail (subtopics + concept cards) → Expanded card (full summary + source links)**. Each click narrows focus rather than overwhelming with everything at once.

## Static Data, No Database

The knowledge graph JSON is imported directly at build time:
```tsx
import graphData from "../../data/knowledge-graph.json";
```

*Why no database*: 807 posts produce a 220-node graph that's ~80KB of JSON. It loads instantly, needs no API server, no connection pool, no auth. The data only changes when you re-run the extraction script, which is a manual one-time operation. A database would add complexity with zero benefit here.

## Source Links: App Deep Links

```
xhsdiscover://item/{noteId}
```

*Why not web URLs*: Xiaohongshu blocks web access from outside mainland China (error code 300031, "This Page Isn't Available Right Now"). The `xhsdiscover://` scheme opens the post directly in the Xiaohongshu mobile app, which works regardless of region. On desktop the link silently does nothing — better than navigating to a 404 page.

## Gemini 2.5 Flash, not Claude

*Why*: The Anthropic API key is an ABSK Bedrock gateway key that requires a gateway URL we don't have. Gemini 2.5 Flash is free-tier, fast, and handles Chinese text well. The `responseMimeType: "application/json"` parameter forces structured JSON output, eliminating the need to regex-parse markdown responses. Thinking is disabled (`thinkingBudget: 0`) to maximize output token budget for the actual data.
