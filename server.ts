import express from "express";
import cors from "cors";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

const app = express();
app.use(cors());
app.use(express.json());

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
      content: [
        {
          type: "text",
          text: JSON.stringify(accounts, null, 2),
        },
      ],
    };
  },
);

// টুল ২: সোশ্যাল মিডিয়ায় আসল পোস্ট করার জন্য (Facebook, Instagram & YouTube Live!)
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
    console.log(`[NEW POST REQUEST] Branch: ${branch} | Platform: ${platform}`);
    console.log(`Content: ${content}`);
    if (imageUrl) console.log(`Image: ${imageUrl}`);
    if (videoUrl) console.log(`Video: ${videoUrl}`);

    const suffix = branch === "digital" ? "DIGITAL" : "COMPUTER";
    const pageId = process.env[`FB_PAGE_ID_${suffix}`];
    const pageToken = process.env[`FB_PAGE_TOKEN_${suffix}`];
    const igUserId = process.env[`IG_USER_ID_${suffix}`];

    try {
      // 1. Facebook Page Post
      if (platform === "facebook") {
        if (!pageId || !pageToken) {
          return {
            content: [
              {
                type: "text",
                text: `Error: Missing FB_PAGE_ID_${suffix} or FB_PAGE_TOKEN_${suffix} in Render Environment.`,
              },
            ],
            isError: true,
          };
        }

        const url = imageUrl
          ? `https://graph.facebook.com/v21.0/${pageId}/photos`
          : `https://graph.facebook.com/v21.0/${pageId}/feed`;

        const body = imageUrl
          ? { url: imageUrl, caption: content, access_token: pageToken }
          : { message: content, access_token: pageToken };

        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = (await res.json()) as any;

        if (!res.ok) {
          return {
            content: [
              {
                type: "text",
                text: `Facebook API Error: ${JSON.stringify(data)}`,
              },
            ],
            isError: true,
          };
        }

        return {
          content: [
            {
              type: "text",
              text: `Successfully posted to Grow Tech ${branch} Facebook! Post ID: ${data.id || data.post_id}`,
            },
          ],
        };
      }

      // 2. Instagram Business Post (Requires imageUrl)
      if (platform === "instagram") {
        if (!igUserId || !pageToken) {
          return {
            content: [
              {
                type: "text",
                text: `Error: Missing IG_USER_ID_${suffix} or FB_PAGE_TOKEN_${suffix} in Render Environment.`,
              },
            ],
            isError: true,
          };
        }
        if (!imageUrl) {
          return {
            content: [
              {
                type: "text",
                text: "Error: Instagram requires a public imageUrl to publish a post.",
              },
            ],
            isError: true,
          };
        }

        // Step A: Create Media Container
        const createRes = await fetch(
          `https://graph.facebook.com/v21.0/${igUserId}/media`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              image_url: imageUrl,
              caption: content,
              access_token: pageToken,
            }),
          },
        );
        const createData = (await createRes.json()) as any;

        if (!createRes.ok || !createData.id) {
          return {
            content: [
              {
                type: "text",
                text: `Instagram Container Error: ${JSON.stringify(createData)}`,
              },
            ],
            isError: true,
          };
        }

        // Wait 5 seconds for Instagram to process the image
        await new Promise((resolve) => setTimeout(resolve, 5000));

        // Step B: Publish Media Container
        const publishRes = await fetch(
          `https://graph.facebook.com/v21.0/${igUserId}/media_publish`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              creation_id: createData.id,
              access_token: pageToken,
            }),
          },
        );
        const publishData = (await publishRes.json()) as any;

        if (!publishRes.ok) {
          return {
            content: [
              {
                type: "text",
                text: `Instagram Publish Error: ${JSON.stringify(publishData)}`,
              },
            ],
            isError: true,
          };
        }

        return {
          content: [
            {
              type: "text",
              text: `Successfully posted to Grow Tech ${branch} Instagram! Post ID: ${publishData.id}`,
            },
          ],
        };
      }

      // 3. YouTube Video / Shorts Upload (Requires videoUrl)
      if (platform === "youtube") {
        const clientId = process.env.YT_CLIENT_ID;
        const clientSecret = process.env.YT_CLIENT_SECRET;
        const refreshToken = process.env[`YT_REFRESH_TOKEN_${suffix}`];

        if (!clientId || !clientSecret || !refreshToken) {
          return {
            content: [
              {
                type: "text",
                text: `Error: Missing YT_CLIENT_ID, YT_CLIENT_SECRET, or YT_REFRESH_TOKEN_${suffix} in Render Environment.`,
              },
            ],
            isError: true,
          };
        }

        if (!videoUrl) {
          return {
            content: [
              {
                type: "text",
                text: "Error: YouTube upload requires a public direct videoUrl (.mp4).",
              },
            ],
            isError: true,
          };
        }

        // Step A: Refresh Token থেকে নতুন Access Token নেওয়া
        const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            refresh_token: refreshToken,
            grant_type: "refresh_token",
          }),
        });
        const tokenData = (await tokenRes.json()) as any;

        if (!tokenRes.ok || !tokenData.access_token) {
          return {
            content: [
              {
                type: "text",
                text: `YouTube Token Error: ${JSON.stringify(tokenData)}`,
              },
            ],
            isError: true,
          };
        }

        const accessToken = tokenData.access_token;

        // Step B: videoUrl থেকে ভিডিও ফাইল ডাউনলোড করা
        const videoRes = await fetch(videoUrl);
        if (!videoRes.ok) {
          return {
            content: [
              {
                type: "text",
                text: `Error downloading video from videoUrl (HTTP ${videoRes.status}). Make sure it is a direct public video link.`,
              },
            ],
            isError: true,
          };
        }
        const contentType = videoRes.headers.get("content-type") || "video/mp4";
        const videoBuffer = Buffer.from(await videoRes.arrayBuffer());

        // Step C: YouTube Resumable Upload সেশন শুরু করা
        const videoTitle = (
          title ||
          content.split("\n")[0] ||
          "Grow Tech Update"
        ).slice(0, 100);
        const initRes = await fetch(
          "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json; charset=UTF-8",
              "X-Upload-Content-Length": String(videoBuffer.byteLength),
              "X-Upload-Content-Type": contentType,
            },
            body: JSON.stringify({
              snippet: {
                title: videoTitle,
                description: content,
                categoryId: "28", // Science & Technology
              },
              status: {
                privacyStatus: privacyStatus || "public",
                selfDeclaredMadeForKids: false,
              },
            }),
          },
        );

        const uploadUrl = initRes.headers.get("location");
        if (!initRes.ok || !uploadUrl) {
          const errText = await initRes.text();
          return {
            content: [
              {
                type: "text",
                text: `YouTube Upload Init Error: ${errText}`,
              },
            ],
            isError: true,
          };
        }

        // Step D: ভিডিও আপলোড করা
        const uploadRes = await fetch(uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": contentType,
            "Content-Length": String(videoBuffer.byteLength),
          },
          body: videoBuffer,
        });
        const uploadData = (await uploadRes.json()) as any;

        if (!uploadRes.ok || !uploadData.id) {
          return {
            content: [
              {
                type: "text",
                text: `YouTube Upload Error: ${JSON.stringify(uploadData)}`,
              },
            ],
            isError: true,
          };
        }

        return {
          content: [
            {
              type: "text",
              text: `Successfully uploaded to Grow Tech ${branch} YouTube! Video ID: ${uploadData.id} | Link: https://youtu.be/${uploadData.id}`,
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text",
            text: `Unsupported platform: ${platform}`,
          },
        ],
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

// টুল ৩: Facebook পেজ থেকে পোস্ট ডিলিট করার জন্য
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
    const suffix = branch === "digital" ? "DIGITAL" : "COMPUTER";
    const pageToken = process.env[`FB_PAGE_TOKEN_${suffix}`];

    if (!pageToken) {
      return {
        content: [
          {
            type: "text",
            text: `Error: Missing FB_PAGE_TOKEN_${suffix} in Render Environment.`,
          },
        ],
        isError: true,
      };
    }

    try {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${postId}?access_token=${pageToken}`,
        { method: "DELETE" },
      );
      const data = (await res.json()) as any;

      if (!res.ok || !data.success) {
        return {
          content: [
            {
              type: "text",
              text: `Facebook Delete Error: ${JSON.stringify(data)}`,
            },
          ],
          isError: true,
        };
      }

      return {
        content: [
          {
            type: "text",
            text: `Successfully deleted Facebook post (${postId}) from Grow Tech ${branch}!`,
          },
        ],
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

// হেলথ চেক রুট (ব্রাউজারে ওপেন করলে দেখতে পাবে)
app.get("/", (req, res) => {
  res.send(
    "Grow Tech Social MCP Server is running! Use /mcp or /sse endpoint.",
  );
});

// ১. Streamable HTTP ট্রান্সপোর্ট (/mcp) — Gemini Connected Apps-এর জন্য সেরা
app.post("/mcp", async (req, res) => {
  try {
    const transport = new StreamableHTTPServerTransport({});
    res.on("close", () => {
      transport.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("MCP Error:", error);
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal Server Error" });
    }
  }
});

// ২. পুরোনো SSE ট্রান্সপোর্ট (/sse) ব্যাকআপ হিসেবে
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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Grow Tech Social MCP server running on port ${PORT}`);
});
