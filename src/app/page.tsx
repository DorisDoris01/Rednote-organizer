"use client";

import { useState } from "react";
import graphData from "../../data/knowledge-graph.json";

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

const nodes = graphData.nodes as GraphNode[];
const links = graphData.links as GraphLink[];

const topics = nodes.filter((n) => n.type === "topic");

function getChildren(parentId: string, allowedTypes?: string[]): GraphNode[] {
  const childIds = links
    .filter((l) => l.source === parentId)
    .map((l) => l.target);
  return nodes.filter(
    (n) => childIds.includes(n.id) && (!allowedTypes || allowedTypes.includes(n.type))
  );
}

function getCrossLinks(topicId: string): GraphNode[] {
  // Collect only subtopic/concept descendants, not other topics
  const allDescendants = new Set<string>([topicId]);
  function collect(id: string) {
    getChildren(id, ["subtopic", "concept"]).forEach((c) => {
      allDescendants.add(c.id);
      collect(c.id);
    });
  }
  collect(topicId);

  const crossLinked = new Set<string>();
  links.forEach((l) => {
    if (allDescendants.has(l.source) && !allDescendants.has(l.target) && l.target !== "root") {
      crossLinked.add(l.target);
    }
    if (allDescendants.has(l.target) && !allDescendants.has(l.source) && l.source !== "root") {
      crossLinked.add(l.source);
    }
  });

  // Only show topic-level cross-links (resolve subtopics to their parent topic)
  const topicIds = new Set(topics.map((t) => t.id));
  const result = new Set<string>();
  crossLinked.forEach((id) => {
    if (topicIds.has(id) && id !== topicId) {
      result.add(id);
    } else {
      // Find parent topic of this node
      const parentLink = links.find((l) => l.target === id && topicIds.has(l.source));
      if (parentLink && parentLink.source !== topicId) {
        result.add(parentLink.source);
      }
    }
  });

  return nodes.filter((n) => result.has(n.id));
}

const TOPIC_COLORS: Record<string, string> = {
  climbing: "#ef4444",
  "ai-tech": "#6366f1",
  "job-search": "#f59e0b",
  "food-cooking": "#f97316",
  "travel-outdoors": "#22c55e",
  "fashion-vintage": "#d946ef",
  "fitness-wellness": "#ec4899",
  "coffee-drinks": "#92400e",
  "finance-investment": "#8b5cf6",
  "study-work": "#0ea5e9",
  photography: "#14b8a6",
  "music-entertainment": "#f43f5e",
  "home-living": "#84cc16",
  "beauty-skincare": "#e879f9",
};

function getColor(topicId: string): string {
  return TOPIC_COLORS[topicId] || "#6b7280";
}

export default function Home() {
  const [activeTopic, setActiveTopic] = useState<string | null>(null);
  const [activeNode, setActiveNode] = useState<GraphNode | null>(null);

  if (!activeTopic) {
    return <TopicGrid onSelect={setActiveTopic} />;
  }

  const topic = nodes.find((n) => n.id === activeTopic)!;
  const subtopics = getChildren(activeTopic, ["subtopic"]);
  const crossLinks = getCrossLinks(activeTopic);
  const color = getColor(activeTopic);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Top bar */}
      <header className="sticky top-0 z-10 bg-white/80 backdrop-blur border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center gap-4">
          <button
            onClick={() => { setActiveTopic(null); setActiveNode(null); }}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div>
            <h1 className="text-xl font-bold" style={{ color }}>
              {topic.label}
            </h1>
            <p className="text-xs text-gray-400">
              {topic.count} posts &middot; {subtopics.length} subtopics
            </p>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-6 py-6">
        {/* Topic summary */}
        <p className="text-sm text-gray-600 mb-8 max-w-2xl">{topic.summary}</p>

        {/* Subtopics */}
        <div className="space-y-6">
          {subtopics.map((sub) => {
            const concepts = getChildren(sub.id, ["concept"]);
            return (
              <div key={sub.id}>
                <div className="flex items-center gap-2 mb-3">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: color }}
                  />
                  <h2 className="text-base font-semibold text-gray-800">
                    {sub.label}
                  </h2>
                  <span className="text-xs text-gray-400">
                    {sub.summary}
                  </span>
                </div>

                {concepts.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 ml-4">
                    {concepts.map((concept) => (
                      <button
                        key={concept.id}
                        onClick={() => setActiveNode(activeNode?.id === concept.id ? null : concept)}
                        className={`text-left p-4 rounded-xl border transition-all ${
                          activeNode?.id === concept.id
                            ? "border-gray-300 bg-white shadow-md"
                            : "border-gray-100 bg-white hover:border-gray-200 hover:shadow-sm"
                        }`}
                      >
                        <h3 className="text-sm font-medium text-gray-900 mb-1">
                          {concept.label}
                        </h3>
                        <p className={`text-xs text-gray-500 ${
                          activeNode?.id === concept.id ? "" : "line-clamp-2"
                        }`}>
                          {concept.summary}
                        </p>
                        {activeNode?.id === concept.id && concept.sources && concept.sources.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-gray-100">
                            <p className="text-xs text-gray-400 mb-1">Source</p>
                            {concept.sources.map((noteId) => (
                              <a
                                key={noteId}
                                href={`xhsdiscover://item/${noteId}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-blue-500 hover:underline block truncate"
                                onClick={(e) => e.stopPropagation()}
                              >
                                Open in Xiaohongshu App
                              </a>
                            ))}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="ml-4 text-xs text-gray-400 italic">
                    AI summarization pending...
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Cross-links */}
        {crossLinks.length > 0 && (
          <div className="mt-10 pt-6 border-t border-gray-200">
            <h3 className="text-sm font-medium text-gray-500 mb-3">Related topics</h3>
            <div className="flex flex-wrap gap-2">
              {crossLinks.map((t) => (
                <button
                  key={t.id}
                  onClick={() => { setActiveTopic(t.id); setActiveNode(null); }}
                  className="px-3 py-1.5 rounded-full text-sm border border-gray-200 text-gray-600 hover:bg-gray-100 transition-colors"
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function TopicGrid({ onSelect }: { onSelect: (id: string) => void }) {
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-6 py-16">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          小红书知识图谱
        </h1>
        <p className="text-gray-500 mb-10">
          {nodes.length} knowledge nodes from {topics.reduce((sum, t) => sum + (t.count || 0), 0)} bookmarks
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {topics.map((topic) => {
            const subtopics = getChildren(topic.id, ["subtopic"]);
            const color = getColor(topic.id);
            return (
              <button
                key={topic.id}
                onClick={() => onSelect(topic.id)}
                className="group text-left p-5 rounded-2xl bg-white border border-gray-100 hover:shadow-lg hover:border-gray-200 transition-all"
              >
                <div
                  className="w-3 h-3 rounded-full mb-3"
                  style={{ backgroundColor: color }}
                />
                <h2 className="text-lg font-semibold text-gray-900 group-hover:text-gray-700">
                  {topic.label}
                </h2>
                <p className="text-xs text-gray-400 mt-1">
                  {topic.count} posts &middot; {subtopics.length} subtopics
                </p>
                <p className="text-xs text-gray-500 mt-2 line-clamp-2">
                  {topic.summary}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
