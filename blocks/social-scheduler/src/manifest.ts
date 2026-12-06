// The block's data sources: the keys the block code reads (getPropertyByKey) mapped to
// the Notion property names. This is the one place to rename a property or point the
// block at a database you already have. Used by the Worker (src/index.ts),
// scripts/setup.mjs and the local preview.
import type { CustomBlockManifestDataSources } from "@notionhq/workers"

export const DATA_SOURCES = {
  posts: {
    name: "Posts",
    description: "LinkedIn posts: drafts, queued and published",
    icon: { type: "emoji", emoji: "📝" },
    properties: {
      title: { name: "Title", type: "title" },
      content: { name: "Content", type: "rich_text" },
      account: { name: "Account", type: "select" },
      linkedinStatus: { name: "LinkedIn Status", type: "status" },
      writtenBy: { name: "Written By", type: "select" },
      sendStatus: { name: "Send Status", type: "select" },
      queueId: { name: "Receipt ID", type: "rich_text" },
      scheduledFor: { name: "Scheduled For", type: "date" },
      scheduleMode: { name: "Schedule Mode", type: "select" },
      requestedTime: { name: "Requested Time", type: "date" },
      sendRequest: { name: "Send Request", type: "rich_text" },
      sendError: { name: "Send Error", type: "rich_text" },
      receipt: { name: "Receipt", type: "rich_text" },
      media: { name: "Media", type: "files" },
      signal: { name: "Signal", type: "relation" },
      socialCut: { name: "Social Cut", type: "relation" },
      date: { name: "Date", type: "date" },
      url: { name: "URL", type: "url" },
      impressions: { name: "Impressions", type: "number" },
      reactions: { name: "# Reactions", type: "number" },
      comments: { name: "# Comments", type: "number" },
      reach: { name: "Reach", type: "number" },
      engagementRate: { name: "Engagement Rate", type: "number" },
      videoViews: { name: "Video Views", type: "number" },
      metricsAsOf: { name: "Metrics As Of", type: "date" },
    },
  },
  signals: {
    name: "Signals",
    description: "Ideas and observations to write from",
    icon: { type: "emoji", emoji: "📡" },
    properties: {
      title: { name: "Signal", type: "title" },
      status: { name: "Status", type: "status" },
      capturedBy: { name: "Captured By", type: "multi_select" },
      capturedDate: { name: "Captured Date", type: "date" },
      sourceType: { name: "Source Type", type: "select" },
      notes: { name: "Notes", type: "rich_text" },
      sourceUrl: { name: "Source URL", type: "url" },
    },
  },
  // Short video clips cut from longer videos. The block only writes the LinkedIn Posts
  // relation (by setting Social Cut on a post).
  cuts: {
    name: "Cuts",
    description: "Video cuts to write from",
    icon: { type: "emoji", emoji: "🎬" },
    properties: {
      name: { name: "Name", type: "title" },
      status: { name: "Status", type: "select" },
      cutId: { name: "Cut ID", type: "rich_text" },
      start: { name: "Start", type: "number" },
      length: { name: "Length", type: "number" },
      frame: { name: "Frame", type: "select" },
      summary: { name: "Summary", type: "rich_text" },
      source: { name: "Source", type: "url" },
      lens: { name: "Lens", type: "select" },
      cutFile: { name: "Cut File", type: "url" },
      videoId: { name: "Video ID", type: "rich_text" },
      finalSha: { name: "Source Hash", type: "rich_text" },
      linkedinPosts: { name: "LinkedIn Posts", type: "relation" },
    },
  },
  // People and organizations a post can @-mention (Write's autocomplete and "Add mention").
  mentions: {
    name: "Mentions",
    description: "People and organizations posts can mention",
    icon: { type: "emoji", emoji: "🏷️" },
    properties: {
      name: { name: "Name", type: "title" },
      kind: { name: "Kind", type: "select" },
      urn: { name: "URN", type: "rich_text" },
      url: { name: "LinkedIn URL", type: "url" },
    },
  },
} as const satisfies CustomBlockManifestDataSources
