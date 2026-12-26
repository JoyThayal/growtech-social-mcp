import express from "express";
import cors from "cors";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";

const app = express();
app.use(cors());

// MCP Server তৈরি
const server = new McpServer({
  name: "growtech-social-mcp",
  version: "1.0.0",
});

// টুল ১: ৬টি অ্যাকাউন্টের লিস্ট দেখার জন্য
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
        platform: "linkedin",
        name: "Grow Tech Digital Solutions (LinkedIn)",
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
        platform: "linkedin",
        name: "Grow Tech Computer Solutions (LinkedIn)",
      },
    ];

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(accounts, null, 2),
        },
      ],
    };
  },
);

// টুল ২: সোশ্যাল মিডিয়ায় পোস্ট করার জন্য (আপাতত মক/টেস্ট মোডে আছে)
server.tool(
  "post_to_social_media",
  "Post content to one of Grow Tech's 6 social media accounts",
  {
    branch: z
      .enum(["digital", "computer"])
      .describe("Select branch: digital or computer"),
    platform: z
      .enum(["facebook", "instagram", "linkedin"])
      .describe("Target platform"),
    content: z.string().describe("The post caption or text"),
    imageUrl: z
      .string()
      .url()
      .optional()
      .describe("Optional public image URL for the post"),
  },
  async ({ branch, platform, content, imageUrl }) => {
    // এখানে পরের ধাপে আমরা আসল Facebook / Instagram / LinkedIn API বসাব।
    console.log(`[NEW POST REQUEST] Branch: ${branch} | Platform: ${platform}`);
    console.log(`Content: ${content}`);
    if (imageUrl) console.log(`Image: ${imageUrl}`);

    return {
      content: [
        {
          type: "text",
          text: `সফলভাবে টেস্ট পোস্ট রিসিভ হয়েছে!\nBranch: ${branch}\nPlatform: ${platform}\nContent: ${content}`,
        },
      ],
    };
  },
);

// SSE (Server-Sent Events) ট্রান্সপোর্ট সেটআপ — যাতে Gemini MCP কানেক্ট করতে পারে
const transports = new Map<string, SSEServerTransport>();

app.get("/sse", async (req, res) => {
  const transport = new SSEServerTransport("/messages", res);
  transports.set(transport.sessionId, transport);

  res.on("close", () => {
    transports.delete(transport.sessionId);
  });

  await server.connect(transport);
});

app.post("/messages", async (req, res) => {
  const sessionId = req.query.sessionId as string;
  const transport = transports.get(sessionId);

  if (transport) {
    await transport.handlePostMessage(req, res);
  } else {
    res.status(404).send("Session not found");
  }
});

// সার্ভার চালু রাখা
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(
    `🚀 Grow Tech Social MCP server running at http://localhost:${PORT}/sse`,
  );
});
