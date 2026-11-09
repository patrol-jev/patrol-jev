import { loadConfig, readEyeKeys } from "@/core/config";
import type { PhotoInput } from "@/core/describe";
import { hasPass, takeQuota, whoFrom } from "@/core/demo-limit";
import { framesOf, newNo, type BulkyEntry } from "@/core/bulky/entry";
import { readBulkyPhotos } from "@/core/bulky/read";
import { explainError } from "@/core/why";

/**
 * 대형폐기물 사진 → 신고서 줄. 키는 서버에만 있다.
 *
 * 돌려주고 잊는다. 사진 · 줄 · 번호 어느 것도 서버에 남지 않는다(한 건은 올린 사람의 브라우저에만 있다).
 * 읽은 사진(긴 변 1024px)은 화면이 테두리를 얹을 수 있게 그대로 돌려준다.
 */

const MAX_PHOTOS = 4;

export async function POST(request: Request) {
  const keys = readEyeKeys();
  if (!keys.claude && !keys.openai) {
    return Response.json({ error: "사진을 읽을 키가 없어요. 품목은 ＋ 로 직접 골라 주세요." }, { status: 503 });
  }

  let body: { photos?: PhotoInput[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "요청을 읽지 못했습니다." }, { status: 400 });
  }
  const photos = Array.isArray(body.photos) ? body.photos : [];
  if (photos.length === 0) return Response.json({ error: "사진이 없습니다." }, { status: 400 });
  if (photos.length > MAX_PHOTOS) return Response.json({ error: `한 번에 ${MAX_PHOTOS}장까지 읽습니다.` }, { status: 400 });

  const quota = takeQuota(whoFrom(request), photos.length, hasPass(request));
  if (!quota.ok) {
    return Response.json({ error: `오늘 읽을 수 있는 장수를 다 썼습니다(남은 ${quota.left}장). 품목은 아래에서 직접 고를 수 있습니다.` }, { status: 429 });
  }

  try {
    const read = await readBulkyPhotos(photos, loadConfig(), keys);
    const entry: BulkyEntry = {
      no: newNo(),
      at: Date.now(),
      thumbs: framesOf(photos),
      captions: read.map((one) => one.captionKo),
      lines: read.flatMap((one) => one.lines),
    };
    return Response.json({ entry, ms: Math.max(0, ...read.map((one) => one.ms)) });
  } catch (error) {
    return Response.json({ error: explainError("vision", error) }, { status: 502 });
  }
}
