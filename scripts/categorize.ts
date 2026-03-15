import Anthropic from "@anthropic-ai/sdk";
import { readFileSync, writeFileSync } from "fs";
import { resolve } from "path";

const client = new Anthropic();

interface RawPost {
  noteId: string;
  title: string;
  author: string;
  likes: string;
  image: string;
  hasVideo: boolean;
  url: string;
  body?: string;
}

interface CategorizedPost extends RawPost {
  category: string;
  summary: string;
  tags: string[];
}

const BATCH_SIZE = 50;

async function categorize(posts: { noteId: string; title: string; body?: string }[]): Promise<Record<string, { category: string; summary: string; tags: string[] }>> {
  const postList = posts.map((p, i) => {
    const bodySnippet = p.body ? p.body.slice(0, 200) : "";
    return `${i + 1}. [${p.noteId}] ${p.title}${bodySnippet ? "\n   " + bodySnippet : ""}`;
  }).join("\n");

  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 8192,
    messages: [
      {
        role: "user",
        content: `You are categorizing Chinese social media (小红书/Rednote) bookmarked posts. For each post below, assign:
1. **category**: One of these categories (pick the best fit):
   - AI/Tech (AI工具, 编程, 技术)
   - Job Hunting (求职, 面试, 简历)
   - Rock Climbing (攀岩)
   - Outdoor/Hiking (户外, 徒步, 露营)
   - Fitness (健身, 运动, 瑜伽)
   - Cooking/Food (做饭, 食谱, 美食探店)
   - Travel (旅行, 攻略)
   - Fashion/Beauty (穿搭, 美妆, 护肤)
   - Home/Design (家居, 装修, 设计)
   - Finance (理财, 投资, 省钱)
   - Language/Learning (语言学习, 英语, 读书)
   - Life/Relationships (生活, 情感, 心理)
   - Pets (宠物)
   - Other
2. **summary**: A 1-sentence Chinese summary of what the post is about (inferred from title and body).
3. **tags**: 2-4 keyword tags in Chinese.

Return ONLY valid JSON: an object where keys are noteId and values are {category, summary, tags}.

Posts:
${postList}`
      }
    ]
  });

  const text = response.content[0].type === "text" ? response.content[0].text : "";
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("Failed to parse response: " + text.slice(0, 200));
  return JSON.parse(jsonMatch[0]);
}

async function main() {
  const rawPath = resolve(__dirname, "../data/raw.json");
  const outPath = resolve(__dirname, "../data/categorized.json");

  const posts: RawPost[] = JSON.parse(readFileSync(rawPath, "utf-8"));
  console.log(`Loaded ${posts.length} posts`);

  const results: Record<string, { category: string; summary: string; tags: string[] }> = {};
  const batches = Math.ceil(posts.length / BATCH_SIZE);

  for (let i = 0; i < batches; i++) {
    const batch = posts.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE);
    console.log(`Processing batch ${i + 1}/${batches} (${batch.length} posts)...`);

    try {
      const batchResults = await categorize(
        batch.map((p) => ({ noteId: p.noteId, title: p.title, body: p.body }))
      );
      Object.assign(results, batchResults);
      console.log(`  Done. Total categorized: ${Object.keys(results).length}`);
    } catch (err) {
      console.error(`  Error in batch ${i + 1}:`, err);
      // Retry once
      try {
        console.log(`  Retrying batch ${i + 1}...`);
        const batchResults = await categorize(
          batch.map((p) => ({ noteId: p.noteId, title: p.title, body: p.body }))
        );
        Object.assign(results, batchResults);
        console.log(`  Retry succeeded. Total categorized: ${Object.keys(results).length}`);
      } catch (retryErr) {
        console.error(`  Retry failed for batch ${i + 1}:`, retryErr);
      }
    }
  }

  // Merge results back into posts
  const categorized: CategorizedPost[] = posts.map((post) => {
    const cat = results[post.noteId];
    return {
      ...post,
      category: cat?.category || "Other",
      summary: cat?.summary || post.title,
      tags: cat?.tags || [],
    };
  });

  writeFileSync(outPath, JSON.stringify(categorized, null, 2), "utf-8");
  console.log(`\nDone! Wrote ${categorized.length} categorized posts to ${outPath}`);

  // Print category distribution
  const dist: Record<string, number> = {};
  categorized.forEach((p) => {
    dist[p.category] = (dist[p.category] || 0) + 1;
  });
  console.log("\nCategory distribution:");
  Object.entries(dist)
    .sort((a, b) => b[1] - a[1])
    .forEach(([cat, count]) => console.log(`  ${cat}: ${count}`));
}

main().catch(console.error);
