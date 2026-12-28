import { deleteFromSupabaseStorage } from "./storage.js";

type Branch = "digital" | "computer";
type Platform = "facebook" | "instagram" | "youtube";

const ok = (text: string) => ({
  content: [{ type: "text" as const, text }],
});

const fail = (text: string) => ({
  content: [{ type: "text" as const, text }],
  isError: true,
});

const getEnv = (branch: Branch) => {
  const suffix = branch === "digital" ? "DIGITAL" : "COMPUTER";
  return {
    suffix,
    pageId: process.env[`FB_PAGE_ID_${suffix}`],
    pageToken: process.env[`FB_PAGE_TOKEN_${suffix}`],
    igUserId: process.env[`IG_USER_ID_${suffix}`],
    ytClientId: process.env.YT_CLIENT_ID,
    ytClientSecret: process.env.YT_CLIENT_SECRET,
    ytRefreshToken: process.env[`YT_REFRESH_TOKEN_${suffix}`],
  };
};

// Helper: YouTube Access Token নেওয়া
async function getYouTubeAccessToken(branch: Branch) {
  const { suffix, ytClientId, ytClientSecret, ytRefreshToken } = getEnv(branch);
  if (!ytClientId || !ytClientSecret || !ytRefreshToken) {
    throw new Error(
      `Missing YouTube credentials for ${suffix} in Render Environment.`,
    );
  }
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: ytClientId,
      client_secret: ytClientSecret,
      refresh_token: ytRefreshToken,
      grant_type: "refresh_token",
    }),
  });
  const tokenData = (await tokenRes.json()) as any;
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(`YouTube Token Error: ${JSON.stringify(tokenData)}`);
  }
  return tokenData.access_token as string;
}

// 1. Facebook Page Post
export async function postToFacebook(
  branch: Branch,
  content: string,
  imageUrl?: string,
) {
  const { suffix, pageId, pageToken } = getEnv(branch);
  if (!pageId || !pageToken) {
    return fail(
      `Error: Missing FB_PAGE_ID_${suffix} or FB_PAGE_TOKEN_${suffix} in Render Environment.`,
    );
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

  if (!res.ok) return fail(`Facebook API Error: ${JSON.stringify(data)}`);

  await deleteFromSupabaseStorage(imageUrl);

  return ok(
    `Successfully posted to Grow Tech ${branch} Facebook! Post ID: ${data.id || data.post_id}`,
  );
}

// 2. Instagram Business Post
export async function postToInstagram(
  branch: Branch,
  content: string,
  imageUrl?: string,
) {
  const { suffix, igUserId, pageToken } = getEnv(branch);
  if (!igUserId || !pageToken) {
    return fail(
      `Error: Missing IG_USER_ID_${suffix} or FB_PAGE_TOKEN_${suffix} in Render Environment.`,
    );
  }
  if (!imageUrl) {
    return fail(
      "Error: Instagram requires a public imageUrl to publish a post.",
    );
  }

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
    return fail(`Instagram Container Error: ${JSON.stringify(createData)}`);
  }

  await new Promise((resolve) => setTimeout(resolve, 5000));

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

  if (!publishRes.ok)
    return fail(`Instagram Publish Error: ${JSON.stringify(publishData)}`);

  await deleteFromSupabaseStorage(imageUrl);

  return ok(
    `Successfully posted to Grow Tech ${branch} Instagram! Post ID: ${publishData.id}`,
  );
}

// 3. YouTube Video / Shorts Upload
export async function postToYouTube(
  branch: Branch,
  content: string,
  videoUrl?: string,
  title?: string,
  privacyStatus: "public" | "unlisted" | "private" = "public",
) {
  if (!videoUrl) {
    return fail(
      "Error: YouTube upload requires a public direct videoUrl (.mp4).",
    );
  }

  const accessToken = await getYouTubeAccessToken(branch);

  const videoRes = await fetch(videoUrl);
  if (!videoRes.ok) {
    return fail(
      `Error downloading video from videoUrl (HTTP ${videoRes.status}). Make sure it is a direct public video link.`,
    );
  }
  const contentType = videoRes.headers.get("content-type") || "video/mp4";
  const videoBuffer = Buffer.from(await videoRes.arrayBuffer());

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
        snippet: { title: videoTitle, description: content, categoryId: "28" },
        status: { privacyStatus, selfDeclaredMadeForKids: false },
      }),
    },
  );
  const uploadUrl = initRes.headers.get("location");
  if (!initRes.ok || !uploadUrl) {
    return fail(`YouTube Upload Init Error: ${await initRes.text()}`);
  }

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
    return fail(`YouTube Upload Error: ${JSON.stringify(uploadData)}`);
  }

  await deleteFromSupabaseStorage(videoUrl);

  return ok(
    `Successfully uploaded to Grow Tech ${branch} YouTube! Video ID: ${uploadData.id} | Link: https://youtu.be/${uploadData.id}`,
  );
}

// 4. Delete Facebook Post
export async function deleteFacebookPost(branch: Branch, postId: string) {
  const { suffix, pageToken } = getEnv(branch);
  if (!pageToken)
    return fail(
      `Error: Missing FB_PAGE_TOKEN_${suffix} in Render Environment.`,
    );

  const res = await fetch(
    `https://graph.facebook.com/v21.0/${postId}?access_token=${pageToken}`,
    { method: "DELETE" },
  );
  const data = (await res.json()) as any;

  if (!res.ok || !data.success)
    return fail(`Facebook Delete Error: ${JSON.stringify(data)}`);
  return ok(
    `Successfully deleted Facebook post (${postId}) from Grow Tech ${branch}!`,
  );
}

// 5. Delete YouTube Video
export async function deleteYouTubeVideo(branch: Branch, videoId: string) {
  const accessToken = await getYouTubeAccessToken(branch);

  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?id=${videoId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (!res.ok) {
    return fail(`YouTube Delete Error (${res.status}): ${await res.text()}`);
  }
  return ok(
    `Successfully deleted YouTube video (${videoId}) from Grow Tech ${branch}!`,
  );
}

// 6. Get Post / Video Analytics (Views, Reach, Likes, Comments, Shares)
export async function getPostAnalytics(
  branch: Branch,
  platform: Platform,
  id: string,
) {
  const { suffix, pageToken } = getEnv(branch);

  if (platform === "youtube") {
    const accessToken = await getYouTubeAccessToken(branch);
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${id}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    const data = (await res.json()) as any;
    if (!res.ok || !data.items?.length) {
      return fail(
        `YouTube Analytics Error: ${JSON.stringify(data)} (Video ID ঠিক আছে কি না চেক করো)`,
      );
    }
    const video = data.items[0];
    return ok(
      JSON.stringify(
        {
          platform: "youtube",
          branch,
          videoId: id,
          title: video.snippet?.title,
          views: video.statistics?.viewCount || "0",
          likes: video.statistics?.likeCount || "0",
          comments: video.statistics?.commentCount || "0",
        },
        null,
        2,
      ),
    );
  }

  if (!pageToken) {
    return fail(
      `Error: Missing FB_PAGE_TOKEN_${suffix} in Render Environment.`,
    );
  }

  if (platform === "facebook") {
    // message ফিল্ড বাদ দেওয়া হয়েছে, কারণ ফটো পোস্টে message থাকে না
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${id}?fields=created_time,shares,reactions.summary(true),comments.summary(true)&access_token=${pageToken}`,
    );
    const data = (await res.json()) as any;
    if (!res.ok) {
      return fail(`Facebook Analytics Error: ${JSON.stringify(data)}`);
    }

    // Facebook Reach/Views আনার চেষ্টা (এরর হলে আসল মেসেজ দেখাবে)
    let reach: number | string = "N/A";
    let views: number | string = "N/A";
    let insightsError: string | undefined;

    try {
      const insightsRes = await fetch(
        `https://graph.facebook.com/v21.0/${id}/insights?metric=post_total_media_view_unique,post_media_view&access_token=${pageToken}`,
      );
      const insightsData = (await insightsRes.json()) as any;

      if (!insightsRes.ok) {
        insightsError =
          insightsData?.error?.message || JSON.stringify(insightsData);
      } else if (!insightsData.data?.length) {
        insightsError = `Empty insights data: ${JSON.stringify(insightsData)}`;
      } else {
        for (const item of insightsData.data) {
          if (item.name === "post_total_media_view_unique") {
            reach = item.values?.[0]?.value ?? 0;
          }
          if (item.name === "post_media_view") {
            views = item.values?.[0]?.value ?? 0;
          }
        }
      }
    } catch (err: any) {
      insightsError = err?.message || String(err);
    }

    return ok(
      JSON.stringify(
        {
          platform: "facebook",
          branch,
          postId: id,
          reactions: data.reactions?.summary?.total_count || 0,
          comments: data.comments?.summary?.total_count || 0,
          shares: data.shares?.count || 0,
          reach,
          views,
          ...(insightsError ? { insightsError } : {}),
          createdAt: data.created_time,
        },
        null,
        2,
      ),
    );
  }

  if (platform === "instagram") {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${id}?fields=caption,like_count,comments_count,media_type,timestamp&access_token=${pageToken}`,
    );
    const data = (await res.json()) as any;
    if (!res.ok) {
      return fail(`Instagram Analytics Error: ${JSON.stringify(data)}`);
    }

    // Instagram Reach/Views আনার চেষ্টা (পারমিশন থাকলে দেখাবে)
    let reach: number | string = "N/A";
    let views: number | string = "N/A";
    try {
      const insightsRes = await fetch(
        `https://graph.facebook.com/v21.0/${id}/insights?metric=reach,views&access_token=${pageToken}`,
      );
      if (insightsRes.ok) {
        const insightsData = (await insightsRes.json()) as any;
        for (const item of insightsData.data || []) {
          if (item.name === "reach") reach = item.values?.[0]?.value ?? 0;
          if (item.name === "views") views = item.values?.[0]?.value ?? 0;
        }
      }
    } catch {
      // insights পারমিশন না থাকলে স্কিপ করবে
    }

    return ok(
      JSON.stringify(
        {
          platform: "instagram",
          branch,
          postId: id,
          mediaType: data.media_type,
          likes: data.like_count || 0,
          comments: data.comments_count || 0,
          reach,
          views,
          createdAt: data.timestamp,
        },
        null,
        2,
      ),
    );
  }

  return fail(`Unsupported platform: ${platform}`);
}

// 7. Get Recent Posts / Videos (FB, IG, YouTube)
export async function getRecentPosts(
  branch: Branch,
  platform: Platform,
  limit: number = 5,
) {
  const { suffix, pageId, pageToken, igUserId } = getEnv(branch);

  if (platform === "youtube") {
    const accessToken = await getYouTubeAccessToken(branch);
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/search?part=snippet&forMine=true&type=video&order=date&maxResults=${limit}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    const data = (await res.json()) as any;
    if (!res.ok) {
      return fail(`YouTube Recent Error: ${JSON.stringify(data)}`);
    }
    const videos = (data.items || []).map((item: any) => ({
      videoId: item.id?.videoId,
      title: item.snippet?.title,
      publishedAt: item.snippet?.publishedAt,
    }));
    return ok(JSON.stringify({ platform: "youtube", branch, videos }, null, 2));
  }

  if (!pageToken) {
    return fail(
      `Error: Missing FB_PAGE_TOKEN_${suffix} in Render Environment.`,
    );
  }

  if (platform === "facebook") {
    if (!pageId) {
      return fail(`Error: Missing FB_PAGE_ID_${suffix} in Render Environment.`);
    }
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${pageId}/published_posts?fields=id,message,created_time&limit=${limit}&access_token=${pageToken}`,
    );
    const data = (await res.json()) as any;
    if (!res.ok) {
      return fail(`Facebook Recent Error: ${JSON.stringify(data)}`);
    }
    const posts = (data.data || []).map((p: any) => ({
      postId: p.id,
      caption: p.message || "(Photo/No caption)",
      createdAt: p.created_time,
    }));
    return ok(JSON.stringify({ platform: "facebook", branch, posts }, null, 2));
  }

  if (platform === "instagram") {
    if (!igUserId) {
      return fail(`Error: Missing IG_USER_ID_${suffix} in Render Environment.`);
    }
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${igUserId}/media?fields=id,caption,media_type,timestamp&limit=${limit}&access_token=${pageToken}`,
    );
    const data = (await res.json()) as any;
    if (!res.ok) {
      return fail(`Instagram Recent Error: ${JSON.stringify(data)}`);
    }
    const posts = (data.data || []).map((p: any) => ({
      postId: p.id,
      mediaType: p.media_type,
      caption: p.caption || "(No caption)",
      createdAt: p.timestamp,
    }));
    return ok(
      JSON.stringify({ platform: "instagram", branch, posts }, null, 2),
    );
  }

  return fail(`Unsupported platform: ${platform}`);
}
