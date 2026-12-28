import express from "express";
import cors from "cors";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  postToFacebook,
  postToInstagram,
  postToYouTube,
  deleteFacebookPost,
  deleteYouTubeVideo,
  getPostAnalytics,
  getRecentPosts,
} from "./platforms.js";

const app = express();
app.use(cors());
app.use(express.json());

const server = new McpServer({
  name: "growtech-social-mcp",
  version: "1.0.0",
});

// টুল ১: ৬টি অ্যাকাউন্টের লিস্ট
server.tool(
  "list_social_accounts",
  "List all 6 connected social media accounts for Grow Tech (Digital Solutions & Computer Solutions)",
  {},
  async () => {
    const accounts = [
      {
        branch: "digital",
        platform: "facebook",
        name: "Grow Tech Digital Solutions (FB)",
      },
      {
        branch: "digital",
        platform: "instagram",
        name: "Grow Tech Digital Solutions (IG)",
      },
      {
        branch: "digital",
        platform: "youtube",
        name: "Grow Tech Digital Solutions (YouTube)",
      },
      {
        branch: "computer",
        platform: "facebook",
        name: "Grow Tech Computer Solutions (FB)",
      },
      {
        branch: "computer",
        platform: "instagram",
        name: "Grow Tech Computer Solutions (IG)",
      },
      {
        branch: "computer",
        platform: "youtube",
        name: "Grow Tech Computer Solutions (YouTube)",
      },
    ];
    return {
      content: [{ type: "text", text: JSON.stringify(accounts, null, 2) }],
    };
  },
);

// টুল ২: সোশ্যাল মিডিয়ায় পোস্ট করা (FB, IG, YouTube)
server.tool(
  "post_to_social_media",
  "Post content to one of Grow Tech's 6 social media accounts",
  {
    branch: z
      .enum(["digital", "computer"])
      .describe("Select branch: digital or computer"),
    platform: z
      .enum(["facebook", "instagram", "youtube"])
      .describe("Target platform"),
    content: z
      .string()
      .describe("The post caption, text, or video description"),
    imageUrl: z
      .string()
      .url()
      .optional()
      .describe("Optional public image URL for FB/IG posts"),
    videoUrl: z
      .string()
      .url()
      .optional()
      .describe("Public direct video URL (.mp4) required for YouTube upload"),
    title: z
      .string()
      .optional()
      .describe(
        "Video title (used for YouTube; falls back to first 90 chars of content)",
      ),
    privacyStatus: z
      .enum(["public", "unlisted", "private"])
      .optional()
      .describe("YouTube video privacy status (default: public)"),
  },
  async ({
    branch,
    platform,
    content,
    imageUrl,
    videoUrl,
    title,
    privacyStatus,
  }) => {
    console.log(`[NEW POST] Branch: ${branch} | Platform: ${platform}`);
    try {
      if (platform === "facebook")
        return await postToFacebook(branch, content, imageUrl);
      if (platform === "instagram")
        return await postToInstagram(branch, content, imageUrl);
      if (platform === "youtube")
        return await postToYouTube(
          branch,
          content,
          videoUrl,
          title,
          privacyStatus,
        );
      return {
        content: [{ type: "text", text: `Unsupported platform: ${platform}` }],
        isError: true,
      };
    } catch (err: any) {
      return {
        content: [
          {
            type: "text",
            text: `Server Error: ${err?.message || String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },
);

// টুল ৩: Facebook পোস্ট ডিলিট করা
server.tool(
  "delete_social_post",
  "Delete a published post from a Grow Tech Facebook page using its Post ID",
  {
    branch: z
      .enum(["digital", "computer"])
      .describe("Select branch: digital or computer"),
    postId: z.string().describe("The exact Facebook Post ID to delete"),
  },
  async ({ branch, postId }) => {
    try {
      return await deleteFacebookPost(branch, postId);
    } catch (err: any) {
      return {
        content: [
          {
            type: "text",
            text: `Server Error: ${err?.message || String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },
);

// টুল ৪: YouTube ভিডিও ডিলিট করা
server.tool(
  "delete_youtube_video",
  "Delete a YouTube video from Grow Tech using its Video ID",
  {
    branch: z
      .enum(["digital", "computer"])
      .describe("Select branch: digital or computer"),
    videoId: z.string().describe("The exact YouTube Video ID to delete"),
  },
  async ({ branch, videoId }) => {
    try {
      return await deleteYouTubeVideo(branch, videoId);
    } catch (err: any) {
      return {
        content: [
          {
            type: "text",
            text: `Server Error: ${err?.message || String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },
);

// টুল ৫: ভিউজ ও অ্যানালিটিক্স দেখা (FB, IG, YouTube)
server.tool(
  "get_post_analytics",
  "Get views, likes, comments, or shares for a published post/video on Facebook, Instagram, or YouTube",
  {
    branch: z
      .enum(["digital", "computer"])
      .describe("Select branch: digital or computer"),
    platform: z
      .enum(["facebook", "instagram", "youtube"])
      .describe("Target platform"),
    id: z.string().describe("The exact Post ID (FB/IG) or Video ID (YouTube)"),
  },
  async ({ branch, platform, id }) => {
    try {
      return await getPostAnalytics(branch, platform, id);
    } catch (err: any) {
      return {
        content: [
          {
            type: "text",
            text: `Server Error: ${err?.message || String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },
);

// টুল ৬: রিসেন্ট পোস্ট বা ভিডিওর লিস্ট ও ID আনা (FB, IG, YouTube)
server.tool(
  "get_recent_posts",
  "Get recent posts or videos (including Post ID / Video ID) from a Grow Tech social media account",
  {
    branch: z
      .enum(["digital", "computer"])
      .describe("Select branch: digital or computer"),
    platform: z
      .enum(["facebook", "instagram", "youtube"])
      .describe("Target platform"),
    limit: z
      .number()
      .min(1)
      .max(20)
      .optional()
      .describe("Number of recent posts to fetch (default: 5)"),
  },
  async ({ branch, platform, limit }) => {
    try {
      return await getRecentPosts(branch, platform, limit ?? 5);
    } catch (err: any) {
      return {
        content: [
          {
            type: "text",
            text: `Server Error: ${err?.message || String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },
);

// হেলথ চেক রুট
app.get("/", (req, res) => {
  res.send(
    "Grow Tech Social MCP Server is running! Use /mcp or /sse endpoint.",
  );
});

// Streamable HTTP (/mcp)
app.post("/mcp", async (req, res) => {
  try {
    const transport = new StreamableHTTPServerTransport({});
    res.on("close", () => transport.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("MCP Error:", error);
    if (!res.headersSent)
      res.status(500).json({ error: "Internal Server Error" });
  }
});

// SSE ব্যাকআপ (/sse)
const transports = new Map<string, SSEServerTransport>();
app.get("/sse", async (req, res) => {
  const transport = new SSEServerTransport("/messages", res);
  transports.set(transport.sessionId, transport);
  res.on("close", () => transports.delete(transport.sessionId));
  await server.connect(transport);
});
app.post("/messages", async (req, res) => {
  const transport = transports.get(req.query.sessionId as string);
  if (transport) await transport.handlePostMessage(req, res);
  else res.status(404).send("Session not found");
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () =>
  console.log(`🚀 Grow Tech Social MCP server running on port ${PORT}`),
);
