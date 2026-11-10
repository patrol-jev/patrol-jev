import table from "./fees.json";

/**
 * 대형폐기물 수수료 표와 셈. 모델을 부르지 않는 쪽이다. 브라우저도 읽는다.
 *
 * 표는 한 자치구 누리집의 「배출 기준」 목록을 옮긴 본보기다(`fees.json` 의 `meta`). 구마다 다르니 자기 구 표로 갈아 끼운다.
 * 조례 별표 1 보다 줄이 많고,
 * 몇 품목은 금액이 다르다(피아노 · 돌침대 2인용 등). 창구가 실제로 받는 금액이 이 목록이라 이것을 쓴다.
 * 표가 바뀌면 JSON 만 갈아 끼운다. 금액을 코드에 적지 않는다.
 *
 * 모델은 줄 번호(`id`)만 고른다. 금액은 여기서 줄 번호로 찾아 수량을 곱한다. 같은 사진이면 같은 금액이 나와야 한다.
 */

export type RowKind =
  /** 한 개에 얼마. 수량은 사진에서 센 개수다. */
  | "base"
  /** 길이 · 무게처럼 재야 하는 단위마다 얼마. 수량(단위 수)은 사람이 잰다. 사진으로 짐작하지 않는다. */
  | "per"
  /** 기본 줄에 덧붙이는 줄(60인치 넘는 TV 의 10인치당 등). 사람이 더한다. */
  | "addon"
  /** 「기타 · 비고란에 품목 기재」 같은 금액만 있는 줄. 사람이 고른다. */
  | "misc";

export interface FeeRow {
  id: string;
  group: string;
  name: string;
  spec: string;
  fee: number;
  kind: RowKind;
}

export interface FeeMeta {
  title: string;
  /** 표를 옮겨 온 날. 화면과 파일 끝에 적는다. */
  read: string;
  count: number;
}

export const FEE_META = table.meta as FeeMeta;
export const FEE_ROWS = table.rows as FeeRow[];

const BY_ID = new Map(FEE_ROWS.map((row) => [row.id, row]));

export function rowById(id: string | null | undefined): FeeRow | null {
  return id ? (BY_ID.get(id) ?? null) : null;
}

/**
 * 이름 견주기용. 띄어쓰기만 걷는다. 괄호는 남긴다(「침대(틀)」 과 「침대(매트리스 …)」 는 다른 품목이다).
 * 「쇼파(소파)」 처럼 표 안에서 철자가 같은 이름끼리만 규격 형제가 된다.
 */
export function nameKey(name: string): string {
  return name.replace(/\s+/g, "");
}

/** 같은 품목의 다른 규격들(자기 포함, 표 차례). 규격을 고르는 칩이 이것을 그린다. */
export function siblings(row: FeeRow): FeeRow[] {
  const key = nameKey(row.name);
  return FEE_ROWS.filter((other) => other.kind !== "misc" && nameKey(other.name) === key);
}

/** 모델에게 보여 주는 줄. 덧붙이는 줄과 금액만 있는 줄은 사람이 고른다. */
export const PICKABLE = FEE_ROWS.filter((row) => row.kind === "base" || row.kind === "per");
export const PICKABLE_IDS = PICKABLE.map((row) => row.id);

/** 신고서 한 줄. 화면이 들고 다니고, 창구로도 이 꼴로 간다. */
export interface BulkyLine {
  key: string;
  /** 고른 표 줄. null 이면 아직 못 고른 것(사람이 고른다). */
  rowId: string | null;
  /** 앞 단계가 사진에서 본 물건 이름(한국어). 고른 줄이 없을 때 보여 준다. */
  seen: string;
  /**
   * 수량. base 는 개수, per 는 단위 수(예: 50cm 당이면 몇 칸).
   * null 이면 재야 하는 줄이다. 셈에 넣지 않고 「길이 확인」 으로 남긴다.
   */
  qty: number | null;
  /** 규격이 사진에서 보이는가. false 면 같은 품목의 다른 규격일 수 있어 사람이 확인한다. */
  sure: boolean;
  /** 몇 번째 사진에서 나왔나(0 부터). 사람이 더한 줄은 -1. */
  photo: number;
  /** 사람이 고쳤으면 true. 화면 색(회색 → 검정)만 바꾼다. */
  touched?: boolean;
  /** 사진 속 자리. 왼쪽 위 · 오른쪽 아래, 0~1 비율. 사람이 더한 줄은 없다. */
  box?: [number, number, number, number];
  /** 크기 어림(cm). 앞 단계가 사진 속 기준물로 어림한 값이고, 사람이 고친다. */
  size?: BulkySize;
  /** 앞 단계가 이 줄(품목 · 규격)을 고른 확신(0~100). 사진 위 테두리 색만 바꾼다. 셈에는 안 쓴다. */
  conf?: number;
  /** 그 줄을 고른 근거로 사진에서 본 것 한 마디(「서랍 3단 · 유리문」). 사진 위 레이어에 적는다. */
  why?: string;
}

export interface BulkySize {
  w: number | null;
  h: number | null;
  d: number | null;
  /** 무엇에 견주어 어림했나(「방문 높이」 등). 사람이 고치면 「직접 잼」. */
  by: string;
  /**
   * 무게 어림(kg). 앞 단계가 본 재질로 어림한 값, 또는 사람이 잰 값.
   * 비중을 아는 품목(`DENSITY`)은 이 값보다 **크기 × 비중** 환산이 앞선다(`weightOf`).
   */
  kg?: number | null;
  /** 사람이 무게를 직접 적었으면 true. 그때는 크기로 환산하지 않는다. */
  kgSet?: boolean;
}

/**
 * 크기로 무게를 환산할 수 있는 품목과 비중(g/cm³). 나무(각목 · 합판 · 원목)는 대개 0.4~0.7 이라 가운데 0.55.
 * 묶음 · 더미는 빈틈이 있어 실제보다 무겁게 나온다. 어림이고, 사람이 고친다.
 */
export const DENSITY: Array<{ match: RegExp; gcm3: number; what: string }> = [{ match: /^폐목재|^나무판|^나무합판/, gcm3: 0.55, what: "나무" }];

export function densityOf(row: FeeRow): { gcm3: number; what: string } | null {
  return DENSITY.find((one) => one.match.test(row.name)) ?? null;
}

/** 단위 줄의 kg 단위(「1kg 당」 → 1). kg 당이 아니면 null. */
export function unitKg(row: FeeRow): number | null {
  if (row.kind !== "per") return null;
  const m = /([\d.]+)\s*(?:kg|㎏|Kg|KG)\s*당/.exec(row.spec);
  return m ? Number(m[1]) : null;
}

/** 크기 × 비중으로 환산한 무게(kg, 소수 한 자리). 비중을 모르거나 세 변이 다 없으면 null. 겉 크기라 더미는 실제보다 무겁게 나온다. */
export function kgFromSize(row: FeeRow | null, size: BulkySize | undefined): number | null {
  const density = row ? densityOf(row) : null;
  if (!density || !size?.w || !size.h || !size.d) return null;
  return Math.round(((size.w * size.h * size.d * density.gcm3) / 1000) * 10) / 10;
}

/**
 * 이 줄의 무게(kg)와 어디서 왔는지.
 *   1. 사람이 무게를 적음 → 그 값
 *   2. 사람이 크기를 잼 + 비중을 아는 품목 → 크기 × 비중 (판재 한 장을 잰 경우)
 *   3. 앞 단계의 무게 어림(재질 · 더미의 빈틈을 보고 어림한 값)
 *   4. 그것도 없으면 크기 × 비중
 * 사진 속 더미를 겉 크기 그대로 환산하면 빈틈까지 나무로 세어 몇 배 무겁게 나온다(2026-11-06 실측: 겉 80×20×40cm → 35kg, 어림 6kg).
 * 그래서 사람이 잰 크기가 아니면 어림이 앞선다.
 */
export function weightOf(row: FeeRow | null, size: BulkySize | undefined): { kg: number; from: "set" | "size" | "guess" } | null {
  if (!size) return null;
  if (size.kgSet && size.kg) return { kg: size.kg, from: "set" };
  const converted = kgFromSize(row, size);
  if (converted && size.by === "직접 잼") return { kg: converted, from: "size" };
  if (size.kg) return { kg: size.kg, from: "guess" };
  return converted ? { kg: converted, from: "size" } : null;
}

/** 단위 줄의 cm 단위(「긴 면 기준 50cm 당」 → 50). cm 가 아닌 단위(kg · 평 · 쪽)는 null. */
export function unitCm(row: FeeRow): number | null {
  if (row.kind !== "per") return null;
  const m = /(\d+)\s*(?:cm|㎝)\s*당/.exec(row.spec);
  return m ? Number(m[1]) : null;
}

/** 단위 줄에서 잴 변. 「폭」 이면 가로, 그 밖(「긴 면」)은 가장 긴 변. */
export function measuredCm(row: FeeRow, size: BulkySize | undefined): number | null {
  if (!size) return null;
  if (/폭/.test(row.spec)) return size.w;
  const sides = [size.w, size.h, size.d].filter((v): v is number => typeof v === "number" && v > 0);
  return sides.length > 0 ? Math.max(...sides) : null;
}

/**
 * 크기로 셈한 칸 수. 표에 올림 · 내림이 없어 **올림**으로 둔다(120cm 를 50cm 당이면 3칸). 담당자가 고친다.
 * cm 단위 줄이 아니거나 잴 변이 없으면 null.
 */
export function unitsFromSize(row: FeeRow, size: BulkySize | undefined): number | null {
  const kgUnit = unitKg(row);
  if (kgUnit) {
    const weight = weightOf(row, size);
    return weight ? Math.max(1, Math.ceil(weight.kg / kgUnit)) : null;
  }
  const unit = unitCm(row);
  const cm = measuredCm(row, size);
  if (!unit || !cm) return null;
  return Math.max(1, Math.ceil(cm / unit));
}

/**
 * 크기 구간으로 갈리는 줄(「긴 면 100cm 이상 ~ 150cm 미만」 「높이 1m 이상」 「32인치 이상 ~ 42인치 미만」).
 * 재는 줄(per)은 크기로 칸 수가 바뀌고, 이 줄들은 크기로 **규격 줄**이 바뀐다. 사람이 크기를 고치면 둘 다 코드가 다시 고른다.
 */
export type BandSide = "long" | "h" | "w" | "dia" | "inch";

export interface Band {
  /** cm(인치 줄은 인치). `lo` 는 0, `hi` 는 Infinity 까지 열린다. */
  lo: number;
  hi: number;
  loIn: boolean;
  hiIn: boolean;
  side: BandSide;
  /** 구간 말고 남는 글(「전기」 「두께1CM」). 이것이 같은 줄끼리만 한 무리다. */
  rest: string;
}

const BOUND = /(\d+(?:\.\d+)?)\s*(cm|㎝|CM|m|M|인치)\s*(미만|이상|이하|초과)/g;

function sideIn(spec: string): BandSide | null {
  if (/인치/.test(spec)) return "inch";
  if (/높이/.test(spec)) return "h";
  if (/폭/.test(spec)) return "w";
  if (/지름/.test(spec)) return "dia";
  if (/긴\s*면|긴\s*쪽/.test(spec)) return "long";
  return null;
}

/** 이 줄의 크기 구간. 낱개 줄(base)이고 규격에 cm · m · 인치 경계가 적혀 있을 때만. */
export function bandOf(row: FeeRow): Band | null {
  if (row.kind !== "base") return null;
  let lo = 0;
  let hi = Infinity;
  let loIn = true;
  let hiIn = false;
  let found = 0;
  for (const m of row.spec.matchAll(BOUND)) {
    const value = Number(m[1]) * (/^m$/i.test(m[2]) ? 100 : 1);
    if (m[3] === "이상" || m[3] === "초과") {
      lo = value;
      loIn = m[3] === "이상";
    } else {
      hi = value;
      hiIn = m[3] === "이하";
    }
    found += 1;
  }
  if (found === 0 || lo > hi) return null;
  const rest = row.spec.replace(BOUND, "").replace(/긴\s*면이?|긴\s*쪽|기준|높이|폭|지름|[~()（）\s]/g, "");
  return { lo, hi, loIn, hiIn, side: sideIn(row.spec) ?? "long", rest };
}

/** 같은 품목에서 크기 구간만 다른 줄들(자기 포함). 둘이 안 되면 빈 목록(크기로 갈리는 품목이 아니다). */
export function bandGroup(row: FeeRow): Array<{ row: FeeRow; band: Band }> {
  const mine = bandOf(row);
  if (!mine) return [];
  const group = siblings(row).flatMap((other) => {
    const band = bandOf(other);
    return band && band.rest === mine.rest ? [{ row: other, band }] : [];
  });
  if (group.length < 2) return [];
  // 「높이 50cm 미만 · 100cm 미만 · 100cm 이상」 처럼 한 줄에만 변 이름이 적힌 무리는 그 변을 같이 쓴다.
  const side = group.map((one) => sideIn(one.row.spec)).find((s) => s !== null) ?? "long";
  return group.map((one) => ({ row: one.row, band: { ...one.band, side } }));
}

/** 구간이 보는 변의 길이(cm, 인치 줄은 대각선 인치). 그 변을 모르면 null. */
export function bandMeasure(side: BandSide, size: BulkySize | undefined): number | null {
  if (!size) return null;
  const pos = (v: number | null) => (typeof v === "number" && v > 0 ? v : null);
  const w = pos(size.w);
  const h = pos(size.h);
  const d = pos(size.d);
  if (side === "h") return h;
  if (side === "w") return w;
  if (side === "dia") return w === null && d === null ? null : Math.max(w ?? 0, d ?? 0);
  if (side === "inch") return w !== null && h !== null ? Math.round(Math.sqrt(w * w + h * h) / 2.54) : null;
  const sides = [w, h, d].filter((v): v is number => v !== null);
  return sides.length > 0 ? Math.max(...sides) : null;
}

export const BAND_SIDE_KO: Record<BandSide, string> = { long: "긴 면", h: "높이", w: "폭", dia: "지름", inch: "화면" };

/**
 * 이 크기에 맞는 규격 줄. 크기로 갈리는 품목이 아니거나 그 변을 모르면 null(줄을 안 바꾼다).
 * 경계가 겹치면(「50cm 이상」 과 「50cm 이하」) 큰 쪽 줄. 표의 가장 큰 구간을 넘으면 가장 큰 줄, 가장 작은 구간 아래면 가장 작은 줄.
 * `over` 는 가장 큰 구간을 넘었다는 표시다(덧붙이는 줄은 사람이 더한다).
 */
export function rowForSize(row: FeeRow, size: BulkySize | undefined): { row: FeeRow; value: number; side: BandSide; over: boolean } | null {
  const group = bandGroup(row);
  if (group.length === 0) return null;
  const side = group[0].band.side;
  const value = bandMeasure(side, size);
  if (value === null) return null;
  const inside = group.filter(({ band }) => (value > band.lo || (band.loIn && value === band.lo)) && (value < band.hi || (band.hiIn && value === band.hi)));
  if (inside.length > 0) {
    const best = inside.reduce((a, b) => (b.band.lo > a.band.lo || (b.band.lo === a.band.lo && b.band.hi < a.band.hi) ? b : a));
    return { row: best.row, value, side, over: false };
  }
  const top = group.reduce((a, b) => (b.band.hi > a.band.hi || (b.band.hi === a.band.hi && b.band.lo > a.band.lo) ? b : a));
  if (value >= top.band.hi) return { row: top.row, value, side, over: true };
  const bottom = group.reduce((a, b) => (b.band.lo < a.band.lo || (b.band.lo === a.band.lo && b.band.hi < a.band.hi) ? b : a));
  if (value <= bottom.band.lo) return { row: bottom.row, value, side, over: false };
  return null;
}

/** 크기가 수수료를 바꾸는 줄인가(재는 줄이거나 크기 구간 줄). 아니면 크기 칸은 보기만 한다. */
export function sizeMatters(row: FeeRow): boolean {
  return unitCm(row) !== null || unitKg(row) !== null || bandGroup(row).length > 0;
}

export function lineFee(line: BulkyLine): number | null {
  const row = rowById(line.rowId);
  if (!row || line.qty === null) return null;
  return row.fee * line.qty;
}

/** 셈에 넣을 수 있는 줄의 합과, 아직 사람이 봐야 하는 줄 수. */
export function totalOf(lines: BulkyLine[]): { won: number; open: number } {
  let won = 0;
  let open = 0;
  for (const line of lines) {
    const fee = lineFee(line);
    if (fee === null) open += 1;
    else won += fee;
  }
  return { won, open };
}

export function won(n: number): string {
  return n.toLocaleString("ko-KR");
}

/**
 * 신고서 규격 칸에 적을 글. 칸이 좁아 화면 안내는 뺀다.
 *   「…을 추가 접수하세요」 → 뺌
 *   덧붙이는 줄(「800ℓ 이상인 경우 : … 100ℓ당(1,000원)을 추가 선택하세요」) → 「100ℓ당 추가」
 *   여덟 자가 넘는 괄호 안내(「(1대로 제한)」 「(식탁 다리가 대리석인 경우, …)」) → 뺌. 「(다리포함)」 같은 짧은 것은 둔다.
 */
export function formSpec(row: FeeRow): string {
  if (row.kind === "addon") {
    const unit = [...row.spec.matchAll(/([\d.]+\s*[^\s(+:]*?당)\s*\(/g)].pop()?.[1];
    if (unit) return `${unit.replace(/\s+/g, "")} 추가`;
  }
  return shortNote(
    row.spec
      .replace(/[,，]?\s*'[^']*'을 추가 접수하세요/, "")
      .replace(/^거울이 포함된 경우$/, ""),
  );
}

/** 여덟 자가 넘는 괄호 안내를 뺀다. 신고서 칸에 들어가는 이름 · 규격에 쓴다. */
export function shortNote(text: string): string {
  return text
    .replace(/\s*[(（]([^()（）]{9,})[)）]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** 단위 줄의 단위 글(「긴 면 기준 50cm 당」). 괄호 안 덧말은 뺀다. 수량 칸 옆에 보여 준다. */
export function unitText(row: FeeRow): string {
  if (row.kind !== "per") return "";
  return row.spec.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
}

/** 모델 지시문에 싣는 표. 금액은 싣지 않는다(고르는 데 필요 없다). */
export function vocabText(): string {
  return PICKABLE.map((row) => `${row.id}: ${row.name}${row.spec ? ` · ${row.spec}` : ""}`).join("\n");
}

/** 사람이 줄을 찾는 검색. 이름 · 규격에 글자가 다 들어 있는 줄. */
export function searchRows(query: string, limit = 30): FeeRow[] {
  const words = query.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return [];
  return FEE_ROWS.filter((row) => words.every((w) => `${row.name} ${row.spec} ${row.group}`.includes(w))).slice(0, limit);
}
