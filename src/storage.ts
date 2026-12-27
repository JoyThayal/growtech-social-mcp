// Helper: পোস্ট সফল হলে Supabase Storage থেকে ফাইল অটো-ডিলিট করা
export async function deleteFromSupabaseStorage(fileUrl?: string) {
  if (!fileUrl) return;

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return;

  // শুধু Supabase Public Storage URL হলেই ডিলিট করবে
  const marker = "/storage/v1/object/public/";
  if (!fileUrl.includes(marker)) return;

  try {
    // URL থেকে bucket এবং file path বের করা (যেমন: "media/12345.mp4")
    const afterMarker = fileUrl.split(marker)[1];
    const deleteUrl = `${supabaseUrl}/storage/v1/object/${afterMarker}`;

    const res = await fetch(deleteUrl, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
      },
    });

    if (res.ok) {
      console.log(`🗑️ Supabase Storage থেকে ফাইল ডিলিট হয়েছে: ${afterMarker}`);
    } else {
      console.error(
        `⚠️ ডিলিট করতে সমস্যা হয়েছে (${res.status}):`,
        await res.text(),
      );
    }
  } catch (err) {
    console.error("Supabase auto-delete error:", err);
  }
}
