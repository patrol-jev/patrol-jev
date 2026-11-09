import { shortNote } from "../bulky/fees";
import { buildHeader, CHAR, type Edge, Fills, PARA } from "./head";
import { packHwpx } from "./package";
import { buildSection, paragraph, table, type Cell } from "./section";

/**
 * 대형폐기물 배출 신고서(조례 별지 제8호서식)를 **코드로 그린다.** 브라우저에서 돈다.
 *
 * 칸 · 글자 · 차례는 서식 원문 그대로다(성명 · 전화번호 · 상호 · 주소 · 배출내역 여덟 줄 · 배출예정일 · 배출장소 ·
 * 조례 문구 · 신고인 · 과태료 안내 · 동장 귀하 · 수입증지 첨부란). 원본 hwp 를 바꿔 채우던 앞판은 표가 쪽에 꽉 차
 * 글이 한 줄만 늘어도 다음 쪽으로 밀렸다. 그래서 행 높이 · 열 너비 · 글자 모양을 여기서 정해 **A4 한 쪽에 고정**한다.
 * 모양은 위험성평가표와 같은 또렷한 서식(`docs/sheet-style.md`)이되, 색 채움 없이 관공서 서식처럼 선만 긋는다.
 *
 * 원문에 없는 두 줄을 더한다: 배출내역 아래 「합계」(전체 품목 수수료의 합, 쪽이 나뉘어도 전체 합)와
 * 배출예정일 아래 「결제방법」(□ 카드 □ 현금, 고른 쪽만 ■).
 *
 * 품목은 한 쪽에 여덟 줄. 넘치면 같은 파일 안에서 다음 쪽에 같은 서식을 한 장 더 그린다.
 * 줄 높이는 두 줄(9pt)까지 들어가게 잡았고, 긴 품목 이름은 첫 별칭만 남긴다(`formName`).
 */

export interface BulkyFormLine {
  name: string;
  spec: string;
  qty: string;
  /** 「11,000」 처럼 콤마 찍은 금액. 칸에 「원」 이 붙는다. */
  fee: string;
}

export interface BulkyFormInput {
  name: string;
  phone: string;
  company: string;
  address: string;
  /** 배출예정일. 사람이 쓴 그대로. */
  outDate: string;
  outPlace: string;
  /** 신고일. 없으면 날짜 줄을 비워 둔다(손으로 쓴다). */
  reportDate: Date | null;
  lines: BulkyFormLine[];
  /** 「19,000」 처럼 콤마 찍은 전체 합계. 없으면 칸에 「원」 만. */
  total?: string;
  /** 결제 방법. 없으면 둘 다 빈 네모(손으로 고른다). */
  pay?: Pay | null;
  /** 조례 문구. 구마다 조례 이름과 조문이 다르다. 없으면 자리만 둔 기본 문장. */
  oath?: string;
}

/** 조례 문구 자리. 자기 구 조례 이름 · 조문으로 바꾼다. */
export const DEFAULT_OATH = "「○○구 폐기물관리조례」에 따라 대형폐기물 배출을 신고합니다.";

export type Pay = "card" | "cash";

/** 결제방법 칸 글. 고른 쪽만 ■. */
export function payText(pay: Pay | null | undefined): string {
  return `${pay === "card" ? "■" : "□"} 카드          ${pay === "cash" ? "■" : "□"} 현금`;
}

export const FORM_LINES = 8;

/** 열 너비. 배출내역 표의 여섯 열이 기준이고, 위아래 칸은 이 열들을 묶어 쓴다. 합 = 49150(본문 너비 안). */
const W = [6400, 13200, 11000, 4200, 7000, 7350] as const;
export const TABLE_WIDTH = W.reduce((a, b) => a + b, 0);
const sum = (from: number, to: number) => W.slice(from, to + 1).reduce((a, b) => a + b, 0);

/** 행 높이(HWPUNIT). 합이 쪽 본문 높이(약 72,800)보다 넉넉히 작게. */
const H = { title: 2700, head: 3000, itemHead: 2600, item: 2900, date: 3200, oath: 13600, stamp: 4600 } as const;
const MARGIN = { side: 340, edge: 130 };
const EDGES: Edge[] = ["left", "right", "top", "bottom"];

/** 품목 이름을 칸에 맞게. 괄호 안 별칭은 첫 하나만, 끝의 「제품」 은 뺀다. 「침대(매트리스, 라텍스, 토퍼)」 → 「침대(매트리스)」. */
export function formName(name: string): string {
  // 별칭을 먼저 하나로 줄이고, 그래도 긴 괄호 안내(「(가스 완전히 뺀 상태만 가능)」)는 뺀다.
  return shortNote(name.replace(/\(\s*([^,)]+?)\s*,[^)]*\)/g, "($1)"))
    .replace(/\s+제품$/, "")
    .trim();
}

function longDate(d: Date | null): string {
  return d ? `${d.getFullYear()}년  ${d.getMonth() + 1}월  ${d.getDate()}일` : "        년      월      일";
}

export function buildBulkyFormHwpx(input: BulkyFormInput): Uint8Array {
  const fills = new Fills();
  const framed = (thick: Edge[]) => fills.id({ border: "firm", thick });
  for (let bits = 0; bits < 16; bits++) framed(EDGES.filter((_, i) => bits & (1 << i)));
  const plain = framed([]);

  const pages = Math.max(1, Math.ceil(input.lines.length / FORM_LINES));
  const blocks: string[] = [];
  for (let page = 0; page < pages; page++) {
    const lines = input.lines.slice(page * FORM_LINES, (page + 1) * FORM_LINES);
    blocks.push(
      paragraph({
        text: pages > 1 ? `[별지 제8호서식] <신설 2020. 12. 31.>   (${page + 1}/${pages}쪽)` : "[별지 제8호서식] <신설 2020. 12. 31.>",
        char: CHAR.note,
        pageBreak: page > 0,
      }),
    );
    blocks.push(sheet(input, lines, page, framed, plain));
  }

  return packHwpx({ header: buildHeader(fills, []), section: buildSection(blocks), binaries: [], title: "대형폐기물 배출 신고서" });
}

type Box = Omit<Cell, "fill">;

function sheet(input: BulkyFormInput, lines: BulkyFormLine[], page: number, framed: (thick: Edge[]) => number, plain: number): string {
  const label = (row: number, col: number, colSpan: number, text: string, height: number, extra: Partial<Box> = {}): Box => ({
    row, col, colSpan, width: sum(col, col + colSpan - 1), height, lines: [text], char: CHAR.sheetLabel, para: PARA.sheetCenter, ...extra,
  });
  const value = (row: number, col: number, colSpan: number, text: string, height: number, extra: Partial<Box> = {}): Box => ({
    row, col, colSpan, width: sum(col, col + colSpan - 1), height, lines: [text], char: CHAR.sheetText, para: PARA.sheet, ...extra,
  });
  const item = (row: number, col: number, text: string, para: number = PARA.sheetCenter): Box => ({
    row, col, width: W[col], height: H.item, lines: [text], char: CHAR.tight, para,
  });

  const rows: Box[][] = [];
  // 0 · 1: 제목 | 처리기간 · 즉시
  rows.push([
    { row: 0, col: 0, colSpan: 5, rowSpan: 2, width: sum(0, 4), height: H.title * 2, lines: ["대형폐기물 배출 신고서"], char: CHAR.sheetTitle, para: PARA.sheetCenter },
    label(0, 5, 1, "처리기간", H.title),
  ]);
  rows.push([value(1, 5, 1, "즉    시", H.title, { para: PARA.sheetCenter })]);
  // 2 · 3 · 4: 성명 · 전화번호 / 상호 / 주소
  rows.push([label(2, 0, 1, "*성명", H.head), value(2, 1, 2, input.name, H.head), label(2, 3, 2, "*전화번호", H.head), value(2, 5, 1, input.phone, H.head, { char: CHAR.tight })]);
  rows.push([label(3, 0, 1, "상호", H.head), value(3, 1, 5, input.company, H.head)]);
  rows.push([label(4, 0, 1, "*주    소", H.head), value(4, 1, 5, input.address, H.head)]);
  // 5: 배출내역 머리. 배출내역 칸은 머리 · 여덟 줄 · 합계를 덮는다.
  rows.push([
    label(5, 0, 1, "배출내역", H.itemHead + H.item * (FORM_LINES + 1), { rowSpan: FORM_LINES + 2 }),
    label(5, 1, 1, "폐기물명", H.itemHead),
    label(5, 2, 1, "규격", H.itemHead),
    label(5, 3, 1, "수량", H.itemHead),
    label(5, 4, 1, "수수료", H.itemHead),
    label(5, 5, 1, "배출요령", H.itemHead),
  ]);
  // 6 ~ 13: 품목 여덟 줄. 배출요령 칸은 여덟 줄을 덮는다.
  for (let i = 0; i < FORM_LINES; i++) {
    const row = 6 + i;
    const one = lines[i];
    const cells: Box[] = [
      item(row, 1, one ? formName(one.name) : "", PARA.sheet),
      item(row, 2, one?.spec ?? "", PARA.sheet),
      item(row, 3, one?.qty ?? ""),
      item(row, 4, one?.fee ? `${one.fee}원` : "원", PARA.right),
    ];
    if (i === 0) cells.push({ ...value(row, 5, 1, "", H.item * FORM_LINES), rowSpan: FORM_LINES, lines: ["신고필증", "부착 후 배출"], para: PARA.sheetCenter });
    rows.push(cells);
  }
  // 14: 합계(전체 품목). 쪽이 나뉘어도 전체 합을 적는다.
  const sumRow = 6 + FORM_LINES;
  rows.push([
    { ...label(sumRow, 1, 3, "합        계", H.item) },
    { ...item(sumRow, 4, input.total ? `${input.total}원` : "원", PARA.right), char: CHAR.sheetLabel },
    value(sumRow, 5, 1, "", H.item),
  ]);
  // 15: 배출예정일 · 배출장소
  const dateRow = sumRow + 1;
  rows.push([label(dateRow, 0, 1, "*배출예정일", H.date), value(dateRow, 1, 2, input.outDate, H.date), label(dateRow, 3, 2, "*배출장소", H.date), value(dateRow, 5, 1, input.outPlace, H.date, { char: CHAR.tight })]);
  // 16: 결제방법
  const payRow = dateRow + 1;
  rows.push([label(payRow, 0, 1, "결제방법", H.head), value(payRow, 1, 5, payText(input.pay), H.head)]);
  // 17: 조례 문구 · 날짜 · 신고인 · 안내 · 동장 귀하
  const oathRow = payRow + 1;
  rows.push([
    {
      row: oathRow, col: 0, colSpan: 6, width: TABLE_WIDTH, height: H.oath, lines: [], vertAlign: "TOP",
      paras: [
        { text: input.oath ?? DEFAULT_OATH, char: CHAR.sheetText, para: PARA.sheet },
        { text: "", char: CHAR.gap },
        { text: longDate(input.reportDate), char: CHAR.sheetText, para: PARA.right },
        { text: `신고인:  ${input.name || "              "}    (서명 또는 날인)`, char: CHAR.sheetText, para: PARA.right },
        { text: "", char: CHAR.gap },
        { text: "※ 신고품목, 수량이 실제 배출한 것과 불일치 할 경우 또는 신고 없이 배출한 품목은 무단투기 과태료가 부과될 수 있습니다.", char: CHAR.note, para: PARA.sheet },
        { text: "", char: CHAR.gap },
        { text: "동장 귀하", char: CHAR.sheetLabel, para: PARA.sheet },
      ],
    },
  ]);
  // 18: 수입증지 첨부란
  const stampRow = oathRow + 1;
  rows.push([label(stampRow, 0, 2, "수입증지 첨부란", H.stamp), value(stampRow, 2, 4, "", H.stamp)]);

  const count = rows.length;
  const body: Cell[][] = rows.map((cells) =>
    cells.map((c) => {
      const thick: Edge[] = [];
      if (c.col === 0) thick.push("left");
      if (c.col + (c.colSpan ?? 1) === W.length) thick.push("right");
      if (c.row === 0) thick.push("top");
      if (c.row + (c.rowSpan ?? 1) === count) thick.push("bottom");
      return { ...c, margin: MARGIN, fill: framed(thick) };
    }),
  );
  const height = H.title * 2 + H.head * 4 + H.itemHead + H.item * (FORM_LINES + 1) + H.date + H.oath + H.stamp;
  // 한 쪽에 들어가게 잡았지만, 칸 글이 넘쳐 표가 길어지면 아래로 잘리지 않고 다음 쪽으로 이어지게 둔다.
  return table({ id: 2000000 + page, zOrder: page, rows: count, cols: W.length, width: TABLE_WIDTH, height, fill: plain, body, split: true });
}
