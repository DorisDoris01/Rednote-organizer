import { GoogleGenerativeAI } from "@google/generative-ai";
import { readFileSync, writeFileSync } from "fs";
import { resolve } from "path";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

interface RawPost {
  noteId: string;
  title: string;
  author: string;
  likes: string;
  body?: string;
}

interface GraphNode {
  id: string;
  label: string;
  type: "root" | "topic" | "subtopic" | "concept";
  summary: string;
  count?: number;
  sources?: string[];
}

interface GraphLink {
  source: string;
  target: string;
}

interface KnowledgeGraph {
  nodes: GraphNode[];
  links: GraphLink[];
}

// --- Pass 1: Categorize posts in batches ---
// Returns a simple noteId -> topicId mapping

const BATCH_SIZE = 100;

async function categorizeBatch(
  posts: RawPost[],
  topicList: string
): Promise<Record<string, string>> {
  const postList = posts.map((p, i) => {
    const body = p.body ? ` | ${p.body.slice(0, 100)}` : "";
    return `${p.noteId}: ${p.title}${body}`;
  }).join("\n");

  const prompt = `Categorize each post into exactly one topic. Return a JSON object mapping noteId to topic_id.

Available topics:
${topicList}

Posts:
${postList}

Return ONLY valid JSON: {"noteId1": "topic_id", "noteId2": "topic_id", ...}`;

  const result = await model.generateContent({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 16384,
      responseMimeType: "application/json",
      // @ts-ignore
      thinkingConfig: { thinkingBudget: 0 },
    },
  });

  return JSON.parse(result.response.text());
}

// --- Pass 0: Discover topics ---

async function discoverTopics(posts: RawPost[]): Promise<{ id: string; label: string }[]> {
  // Send a sample of titles to discover what topics exist
  const sample = posts.map((p) => p.title).join("\n");

  const prompt = `You are analyzing ${posts.length} Chinese social media (小红书/Rednote) bookmarked posts.
Look at ALL the titles below and identify 8-15 main topics that best categorize this collection.

Use Chinese topic names where natural (e.g. 攀岩, 求职, 美食/做饭).
Use English for tech topics if appropriate (e.g. AI/Tech).

Return ONLY valid JSON:
[
  { "id": "climbing", "label": "攀岩" },
  { "id": "ai-tech", "label": "AI/Tech" },
  ...
]

Titles:
${sample}`;

  const result = await model.generateContent({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 2048,
      responseMimeType: "application/json",
      // @ts-ignore
      thinkingConfig: { thinkingBudget: 0 },
    },
  });

  return JSON.parse(result.response.text());
}

// --- Pass 2: Extract knowledge per topic ---

interface TopicDetail {
  summary: string;
  subtopics: {
    id: string;
    label: string;
    summary: string;
    concepts: {
      id: string;
      label: string;
      summary: string;
      sourceNoteIds: string[];
    }[];
  }[];
  crossLinks?: string[];
}

async function extractTopicKnowledge(
  topicId: string,
  topicLabel: string,
  posts: RawPost[],
  allTopicIds: string[]
): Promise<TopicDetail> {
  const postList = posts.map((p, i) => {
    const body = p.body ? `\n   ${p.body.slice(0, 300)}` : "";
    return `${i + 1}. [${p.noteId}] ${p.title} (by ${p.author}, ${p.likes} likes)${body}`;
  }).join("\n");

  const otherTopics = allTopicIds.filter((id) => id !== topicId);

  const prompt = `You are building a knowledge graph from ${posts.length} bookmarked 小红书 posts about "${topicLabel}".

Analyze these posts and extract structured knowledge:

1. **Topic summary**: 1 sentence Chinese summary of this entire topic.
2. **Subtopics**: Group the posts into 2-6 subtopics. Each subtopic needs:
   - id: lowercase English slug (e.g. "technique", "gear")
   - label: Chinese display name
   - summary: 1 sentence Chinese description
3. **Concepts**: Under each subtopic, extract 2-5 key knowledge concepts. Each concept needs:
   - id: lowercase English slug
   - label: Chinese display name (short, 2-6 chars)
   - summary: A knowledge summary in Chinese (3-5 sentences). This should synthesize the actual knowledge/advice from the posts, NOT just describe what the posts are about. Write it as useful reference material.
   - sourceNoteIds: array of noteIds from the posts that contribute to this concept
4. **Cross-links**: Which of these other topics are related? ${JSON.stringify(otherTopics)}

Return ONLY valid JSON:
{
  "summary": "...",
  "subtopics": [
    {
      "id": "technique",
      "label": "攀岩技巧",
      "summary": "...",
      "concepts": [
        { "id": "footwork", "label": "脚法", "summary": "...", "sourceNoteIds": ["abc123"] }
      ]
    }
  ],
  "crossLinks": ["outdoor", "fitness"]
}

Posts:
${postList}`;

  const result = await model.generateContent({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 16384,
      responseMimeType: "application/json",
      // @ts-ignore
      thinkingConfig: { thinkingBudget: 0 },
    },
  });

  return JSON.parse(result.response.text());
}

// --- Main ---

async function main() {
  const rawPath = resolve(__dirname, "../rednote_favorites.json");
  const outPath = resolve(__dirname, "../data/knowledge-graph.json");

  const posts: RawPost[] = JSON.parse(readFileSync(rawPath, "utf-8"));
  console.log(`Loaded ${posts.length} posts\n`);

  // Pass 0: Discover topics
  console.log("=== Pass 0: Discovering topics ===");
  const topics = await discoverTopics(posts);
  console.log(`Found ${topics.length} topics:`);
  topics.forEach((t) => console.log(`  ${t.id}: ${t.label}`));

  const topicList = topics.map((t) => `- ${t.id}: ${t.label}`).join("\n");

  // Pass 1: Categorize in batches
  console.log("\n=== Pass 1: Categorizing all posts ===");
  const noteToTopic: Record<string, string> = {};
  const batches = Math.ceil(posts.length / BATCH_SIZE);

  for (let i = 0; i < batches; i++) {
    const batch = posts.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE);
    console.log(`  Batch ${i + 1}/${batches} (${batch.length} posts)...`);
    try {
      const result = await categorizeBatch(batch, topicList);
      Object.assign(noteToTopic, result);
      console.log(`    Done. Total categorized: ${Object.keys(noteToTopic).length}`);
    } catch (err: any) {
      console.error(`    Error: ${err.message}`);
      // Retry once
      try {
        console.log(`    Retrying...`);
        const result = await categorizeBatch(batch, topicList);
        Object.assign(noteToTopic, result);
      } catch (retryErr: any) {
        console.error(`    Retry failed: ${retryErr.message}`);
      }
    }
  }

  // Group posts by topic
  const topicPosts: Record<string, RawPost[]> = {};
  const postById = new Map(posts.map((p) => [p.noteId, p]));
  for (const [noteId, topicId] of Object.entries(noteToTopic)) {
    const post = postById.get(noteId);
    if (post) {
      if (!topicPosts[topicId]) topicPosts[topicId] = [];
      topicPosts[topicId].push(post);
    }
  }

  console.log("\nTopic distribution:");
  const allTopicIds = topics.map((t) => t.id);
  for (const t of topics) {
    console.log(`  ${t.label}: ${topicPosts[t.id]?.length || 0} posts`);
  }

  // Pass 2: Extract knowledge per topic
  console.log("\n=== Pass 2: Extracting knowledge per topic ===");
  const graph: KnowledgeGraph = {
    nodes: [{ id: "root", label: "我的收藏", type: "root", summary: `${posts.length}篇小红书收藏的知识图谱` }],
    links: [],
  };

  for (const topic of topics) {
    const tPosts = topicPosts[topic.id];
    if (!tPosts || tPosts.length === 0) {
      console.log(`\nSkipping ${topic.label} (no posts)`);
      continue;
    }

    console.log(`\nProcessing: ${topic.label} (${tPosts.length} posts)...`);
    const detail = await extractTopicKnowledge(topic.id, topic.label, tPosts, allTopicIds);

    // Add topic node
    graph.nodes.push({
      id: topic.id,
      label: topic.label,
      type: "topic",
      count: tPosts.length,
      summary: detail.summary,
    });
    graph.links.push({ source: "root", target: topic.id });

    // Add subtopics and concepts
    for (const sub of detail.subtopics) {
      const subId = `${topic.id}-${sub.id}`;
      graph.nodes.push({
        id: subId,
        label: sub.label,
        type: "subtopic",
        summary: sub.summary,
      });
      graph.links.push({ source: topic.id, target: subId });

      for (const concept of sub.concepts) {
        const conceptId = `${topic.id}-${sub.id}-${concept.id}`;
        graph.nodes.push({
          id: conceptId,
          label: concept.label,
          type: "concept",
          summary: concept.summary,
          sources: concept.sourceNoteIds,
        });
        graph.links.push({ source: subId, target: conceptId });
      }
    }

    // Add cross-links
    if (detail.crossLinks) {
      for (const linked of detail.crossLinks) {
        if (allTopicIds.includes(linked)) {
          graph.links.push({ source: topic.id, target: linked });
        }
      }
    }

    // Save progress after each topic
    writeFileSync(outPath, JSON.stringify(graph, null, 2), "utf-8");
  }

  console.log(`\nDone! Knowledge graph written to ${outPath}`);
  console.log(`  ${graph.nodes.length} nodes, ${graph.links.length} links`);
}

main().catch(console.error);
