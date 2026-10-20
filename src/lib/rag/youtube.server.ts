/** YouTube caption fetching. Produces text with [mm:ss] markers so answers can cite timestamps. */

export function parseVideoId(url: string): string | null {
  const trimmed = url.trim();
  if (/^[\w-]{11}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/,
  );
  return match?.[1] ?? null;
}

export function formatTimestamp(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/<[^>]+>/g, "");
}

const NO_TRANSCRIPT =
  "We couldn't get this video's transcript. You can upload a transcript file instead.";

export async function fetchTranscript(videoId: string): Promise<{ title: string; text: string }> {
  const res = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "com.google.android.youtube/20.10.38 (Linux; U; Android 14)" },
    body: JSON.stringify({
      context: { client: { clientName: "ANDROID", clientVersion: "20.10.38", androidSdkVersion: 34, hl: "en" } },
      videoId,
    }),
  });
  if (!res.ok) throw new Error(NO_TRANSCRIPT);
  const player = (await res.json()) as {
    videoDetails?: { title?: string };
    captions?: {
      playerCaptionsTracklistRenderer?: {
        captionTracks?: Array<{ baseUrl: string; languageCode: string; kind?: string }>;
      };
    };
  };
  const tracks = player.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  if (tracks.length === 0) throw new Error(NO_TRANSCRIPT);
  const track =
    tracks.find((t) => t.languageCode.startsWith("en") && t.kind !== "asr") ??
    tracks.find((t) => t.languageCode.startsWith("en")) ??
    tracks[0]!;

  const xmlRes = await fetch(track.baseUrl.replace(/&fmt=[^&]+/, ""));
  const xml = await xmlRes.text();

  const lines: Array<{ start: number; text: string }> = [];
  // Supports both <text start="1.2"> (srv1) and <p t="1200"> (srv3) formats.
  for (const m of xml.matchAll(/<text[^>]*start="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g)) {
    lines.push({ start: Number(m[1]), text: decodeEntities(m[2]!) });
  }
  if (lines.length === 0) {
    for (const m of xml.matchAll(/<p[^>]*\bt="(\d+)"[^>]*>([\s\S]*?)<\/p>/g)) {
      lines.push({ start: Number(m[1]) / 1000, text: decodeEntities(m[2]!) });
    }
  }
  if (lines.length === 0) throw new Error(NO_TRANSCRIPT);

  // Group into ~30-second paragraphs, each prefixed with its start time.
  const paragraphs: string[] = [];
  let bucketStart = lines[0]!.start;
  let bucket: string[] = [];
  for (const line of lines) {
    if (line.start - bucketStart >= 30 && bucket.length > 0) {
      paragraphs.push(`[${formatTimestamp(bucketStart)}] ${bucket.join(" ")}`);
      bucket = [];
      bucketStart = line.start;
    }
    const clean = line.text.replace(/\s+/g, " ").trim();
    if (clean) bucket.push(clean);
  }
  if (bucket.length) paragraphs.push(`[${formatTimestamp(bucketStart)}] ${bucket.join(" ")}`);

  return { title: player.videoDetails?.title?.trim() || `YouTube video ${videoId}`, text: paragraphs.join("\n") };
}
