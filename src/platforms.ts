import { deleteFromSupabaseStorage } from "./storage.js";

type Branch = "digital" | "computer";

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

  // পোস্ট সফল হলে Supabase থেকে ছবি অটো-ডিলিট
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
    return fail(`Instagram Container Error: ${JSON.stringify(createData)}`);
  }

  // Process delay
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

  if (!publishRes.ok)
    return fail(`Instagram Publish Error: ${JSON.stringify(publishData)}`);

  // পোস্ট সফল হলে Supabase থেকে ছবি অটো-ডিলিট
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
  const { suffix, ytClientId, ytClientSecret, ytRefreshToken } = getEnv(branch);
  if (!ytClientId || !ytClientSecret || !ytRefreshToken) {
    return fail(
      `Error: Missing YT_CLIENT_ID, YT_CLIENT_SECRET, or YT_REFRESH_TOKEN_${suffix} in Render Environment.`,
    );
  }
  if (!videoUrl) {
    return fail(
      "Error: YouTube upload requires a public direct videoUrl (.mp4).",
    );
  }

  // Step A: Access Token নেওয়া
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
    return fail(`YouTube Token Error: ${JSON.stringify(tokenData)}`);
  }

  // Step B: videoUrl থেকে ভিডিও ডাউনলোড
  const videoRes = await fetch(videoUrl);
  if (!videoRes.ok) {
    return fail(
      `Error downloading video from videoUrl (HTTP ${videoRes.status}). Make sure it is a direct public video link.`,
    );
  }
  const contentType = videoRes.headers.get("content-type") || "video/mp4";
  const videoBuffer = Buffer.from(await videoRes.arrayBuffer());

  // Step C: Resumable Upload সেশন শুরু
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
        Authorization: `Bearer ${tokenData.access_token}`,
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

  // Step D: ভিডিও আপলোড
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

  // আপলোড সফল হলে Supabase থেকে ভিডিও অটো-ডিলিট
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
  const { suffix, ytClientId, ytClientSecret, ytRefreshToken } = getEnv(branch);
  if (!ytClientId || !ytClientSecret || !ytRefreshToken) {
    return fail(
      `Error: Missing YouTube credentials for ${suffix} in Render Environment.`,
    );
  }

  // Step A: Refresh Token থেকে নতুন Access Token নেওয়া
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
    return fail(`YouTube Token Error: ${JSON.stringify(tokenData)}`);
  }

  // Step B: YouTube Data API v3 দিয়ে ভিডিও ডিলিট করা
  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?id=${videoId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    },
  );

  if (!res.ok) {
    return fail(`YouTube Delete Error (${res.status}): ${await res.text()}`);
  }
  return ok(
    `Successfully deleted YouTube video (${videoId}) from Grow Tech ${branch}!`,
  );
}
