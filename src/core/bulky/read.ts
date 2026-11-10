import type { PatrolConfig } from "../config";
import { koreanOnly, type PhotoInput } from "../describe";
import { glance, type EyeKeys } from "../eyes";
import { mapWithConcurrency } from "../jev";
import { rowById, rowForSize, unitsFromSize, type BulkyLine, type BulkySize } from "./fees";
import { BULKY_SHAPE, bulkyVisionSystem } from "./judgment";

/**
 * 버릴 것 사진 → 신고서 줄. 서버에서만 돈다.
 *
 * 모델이 고른 줄 번호가 표에 없으면 버리고 「못 고름」 으로 둔다. 금액은 여기서도 셈하지 않는다(줄 번호만 넘긴다).
 * 재는 줄(per)은 크기 · 무게 어림으로 칸 수를 코드가 셈하고(`unitsFromSize`), 어림이 없거나 셈할 단위가 아니면(평 · 쪽) 비운다.
 * 어느 쪽이든 그 줄은 `sure: false` 로 사람에게 간다.
 * 크기 구간으로 갈리는 줄(서랍장 · 화분 · 텔레비전 등)은 모델이 고른 구간 대신 **크기 어림에 맞는 구간**을 코드가 고른다(`rowForSize`).
 * 화면에 적힌 크기와 규격 · 금액이 어긋나지 않게 하려는 것이다.
 */

export interface BulkyRead {
  index: number;
  captionKo: string;
  lines: BulkyLine[];
  ms: number;
}

/** 한 장에서 받는 물건 수의 천장. 신고서 한 장이 여덟 줄이다. */
const MAX_ITEMS = 8;
/** 사람 키보다 한참 큰 값은 어림이 빗나간 것이다. 버린다. */
const MAX_CM = 600;

export async function readBulkyPhotos(photos: PhotoInput[], config: PatrolConfig, keys: EyeKeys): Promise<BulkyRead[]> {
  return mapWithConcurrency(photos, config.vision.concurrency, async (photo, i) => {
    const started = Date.now();
    const seen = await glance(photo, bulkyVisionSystem(), BULKY_SHAPE, config, keys);
    const ms = Date.now() - started;
    return { index: photo.index, ms, ...linesFrom(seen.text, i) };
  });
}

/** 모델의 JSON 글 → 줄. 꼴을 벗어났으면 빈 장으로 간다(사람이 직접 더한다). 검사도 이것을 부른다. */
export function linesFrom(text: string, photo: number): { captionKo: string; lines: BulkyLine[] } {
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { captionKo: "", lines: [] };
  }
  const raw = Array.isArray(value.items) ? (value.items as Record<string, unknown>[]) : [];
  const lines = raw.slice(0, MAX_ITEMS).map((one, n): BulkyLine => {
    const picked = rowById(typeof one.row === "string" ? one.row : null);
    const count = typeof one.count === "number" && Number.isInteger(one.count) && one.count > 0 ? one.count : 1;
    const seenName = koreanOnly(typeof one.name_ko === "string" ? one.name_ko : "") || "알 수 없는 물건";
    const size = sizeFrom(one);
    const row = picked ? (rowForSize(picked, size)?.row ?? picked) : null;
    const box = boxFrom(one.box);
    return {
      key: `p${photo}-${n}`,
      rowId: row?.id ?? null,
      seen: seenName,
      qty: row?.kind === "per" ? (unitsFromSize(row, size) ?? null) : count,
      sure: Boolean(row) && one.spec_visible === true && row?.kind !== "per",
      photo,
      ...(box ? { box } : {}),
      ...(size ? { size } : {}),
      ...confFrom(one, Boolean(row)),
    };
  });
  return { captionKo: koreanOnly(typeof value.caption_ko === "string" ? value.caption_ko : ""), lines };
}

/** 확신(0~100)과 근거 한 마디. 줄을 못 골랐으면 확신 0. 모델이 안 냈으면 둘 다 없다(테두리는 `sure` 로 색을 정한다). */
function confFrom(one: Record<string, unknown>, matched: boolean): { conf?: number; why?: string } {
  const out: { conf?: number; why?: string } = {};
  if (typeof one.confidence === "number" && Number.isFinite(one.confidence)) out.conf = matched ? Math.round(Math.min(100, Math.max(0, one.confidence))) : 0;
  const why = koreanOnly(typeof one.why_ko === "string" ? one.why_ko : "").replace(/\s*·\s*/g, " · ").slice(0, 30);
  if (why && matched) out.why = why;
  return out;
}

function cm(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v > 0 && v <= MAX_CM ? Math.round(v) : null;
}

/** 무게 어림의 천장(kg). 그보다 무거운 것은 대형폐기물 수거 대상이 아니거나 어림이 빗나간 것이다. */
const MAX_KG = 500;

function sizeFrom(one: Record<string, unknown>): BulkySize | undefined {
  const size = { w: cm(one.width_cm), h: cm(one.height_cm), d: cm(one.depth_cm) };
  const kg = typeof one.weight_kg === "number" && Number.isFinite(one.weight_kg) && one.weight_kg > 0 && one.weight_kg <= MAX_KG ? Math.round(one.weight_kg * 10) / 10 : null;
  if (size.w === null && size.h === null && size.d === null && kg === null) return undefined;
  const by = koreanOnly(typeof one.size_basis === "string" ? one.size_basis : "").slice(0, 30);
  return { ...size, by: by || "기준물 없음", kg };
}

/** 천분율 [x0, y0, x1, y1] → 0~1 비율. 뒤집혔으면 바로잡고, 너무 작거나 꼴이 틀리면 버린다. */
export function boxFrom(v: unknown): [number, number, number, number] | undefined {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((n) => typeof n === "number" && Number.isFinite(n))) return undefined;
  const c = (n: number) => Math.min(1, Math.max(0, n / 1000));
  const [a, b, x, y] = (v as number[]).map(c);
  const box: [number, number, number, number] = [Math.min(a, x), Math.min(b, y), Math.max(a, x), Math.max(b, y)];
  if (box[2] - box[0] < 0.02 || box[3] - box[1] < 0.02) return undefined;
  return box;
}
