import type { BulkyLine } from "./fees";

/**
 * 사진을 한 번 읽은 결과 한 건. 서버는 돌려주고 잊는다. 남는 자리는 올린 사람의 브라우저(localStorage)뿐이다.
 * 번호는 내려받는 파일 이름에 붙는 여섯 자리일 뿐, 서버 어디에도 적히지 않는다.
 */
export interface BulkyEntry {
  no: string;
  at: number;
  /** 읽은 사진 그대로(긴 변 1024px · `data:` 주소). 화면이 그 위에 테두리를 얹는다. */
  thumbs: string[];
  captions: string[];
  lines: BulkyLine[];
}

/** 긴 변 1024px JPEG 의 base64. 대개 150~400KB 다. 그보다 큰 것은 화면에 싣지 않는다. */
const THUMB_MAX = 700_000;

/** 읽으러 온 줄인 사진을 화면이 다시 보여 줄 사진으로. JPEG 만, 넉 장까지. */
export function framesOf(photos: Array<{ data?: unknown; mediaType?: unknown }>): string[] {
  return photos
    .filter((p) => p.mediaType === "image/jpeg" && typeof p.data === "string" && p.data.length <= THUMB_MAX)
    .slice(0, 4)
    .map((p) => `data:image/jpeg;base64,${p.data as string}`);
}

/** 파일 이름에 붙는 여섯 자리. 시각에서 나오고 겹쳐도 상관없다(서버가 안 센다). */
export function newNo(now = Date.now()): string {
  return String(100_000 + (now % 900_000));
}
