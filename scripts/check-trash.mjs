/**
 * 대형폐기물 신고서(`/trash`) 회귀 검사.
 *
 * **API 를 부르지 않습니다.** 지어낸 모델 답과 사람 이름(홍길동)으로 봅니다.
 *
 *   npm run check:trash      (노드 22 이상)
 */

import { FEE_META, FEE_ROWS, PICKABLE_IDS, bandGroup, rowForSize, sizeMatters, formSpec, lineFee, rowById, searchRows, siblings, totalOf, unitCm, unitKg, unitsFromSize, vocabText, weightOf } from "../src/core/bulky/fees.ts";
import { BULKY_SHAPE } from "../src/core/bulky/judgment.ts";
import { boxFrom, linesFrom } from "../src/core/bulky/read.ts";
import { TABLE_WIDTH, buildBulkyFormHwpx, formName, payText } from "../src/core/hwpx/bulky-form.ts";
import { openHwpx } from "../src/core/hwpx/read.ts";

const problems = [];
let checked = 0;
function check(name, condition, detail = "") {
  checked++;
  if (condition) console.log(`OK   ${name}`);
  else problems.push(`${name}${detail ? ` : ${detail}` : ""}`);
}

// ── ① 표
check("표 줄 수가 meta 와 같다", FEE_ROWS.length === FEE_META.count, `${FEE_ROWS.length} ≠ ${FEE_META.count}`);
check("줄 번호가 겹치지 않는다", new Set(FEE_ROWS.map((r) => r.id)).size === FEE_ROWS.length);
check("금액은 0 이상의 정수", FEE_ROWS.every((r) => Number.isInteger(r.fee) && r.fee >= 0));
check("모델이 고르는 줄은 base · per 뿐", PICKABLE_IDS.every((id) => ["base", "per"].includes(rowById(id)?.kind)));
check("지시문 표에 금액이 없다", !/\d원/.test(vocabText()));
check("스키마 enum = 고를 줄 + none", BULKY_SHAPE.schema.properties.items.items.properties.row.enum.length === PICKABLE_IDS.length + 1);
const sofa2 = FEE_ROWS.find((r) => r.name === "쇼파(소파)" && r.spec === "2인용");
check("소파 2인용 7,000원", sofa2?.fee === 7000);
check("소파 형제에 1인용이 있다", siblings(sofa2).some((r) => r.spec === "1인용"));
check("화장대 규격 칸에 안내 문구를 안 적는다", formSpec(FEE_ROWS.find((r) => r.name === "화장대")) === "");
const mattress = FEE_ROWS.find((r) => r.name.startsWith("침대(매트리스"));
check("매트리스 형제에 침대틀이 안 섞인다", siblings(mattress).every((r) => r.name === mattress.name) && siblings(mattress).length >= 5);
check("「캐리어」 로 가방류를 찾는다", searchRows("캐리어").some((r) => r.name.startsWith("가방류")));
const shelf = FEE_ROWS.find((r) => r.name === "책장(책꽂이)");
check("책장은 재는 줄(per)", shelf?.kind === "per");

// ── ①-1 크기 구간 줄: 크기를 고치면 규격 줄과 금액이 따라간다
const drawer = FEE_ROWS.find((r) => r.name === "서랍장" && r.kind === "base");
const at = (row, w, h = 20, d = 10) => rowForSize(row, { w, h, d, by: "직접 잼" });
check("서랍장은 크기 구간 넷", bandGroup(drawer).length === 4);
check("서랍장 긴 면 30cm → 1,500원", at(drawer, 30)?.row.fee === 1500);
check("서랍장 긴 면 50cm → 3,000원(경계는 큰 쪽)", at(drawer, 50)?.row.fee === 3000);
check("서랍장 긴 면 120cm → 4,500원", at(drawer, 120)?.row.fee === 4500);
check("서랍장 긴 면이 높이여도 긴 변으로 본다", at(drawer, 40, 160)?.row.fee === 6000);
check("서랍장 200cm 넘음 → 가장 큰 구간 + 넘음 표시", at(drawer, 230)?.row.fee === 6000 && at(drawer, 230)?.over === true);
check("크기를 모르면 줄을 안 바꾼다", rowForSize(drawer, undefined) === null && rowForSize(drawer, { w: null, h: null, d: null, by: "" }) === null);
const tv = FEE_ROWS.find((r) => r.name.startsWith("텔레비전(TV)") && r.kind === "base");
check("텔레비전은 대각선 인치로 고른다(122×69cm → 55인치 → 6,000원)", at(tv, 122, 69)?.row.fee === 6000, String(at(tv, 122, 69)?.value));
const wardrobe = FEE_ROWS.find((r) => r.name === "장롱");
check("장롱은 폭으로(100cm → 10,000원 · 높이는 안 봄)", at(wardrobe, 100, 220)?.row.fee === 10000);
const pot = FEE_ROWS.find((r) => r.name.startsWith("항아리"));
check("항아리는 높이로(25cm → 1,000원 · 60cm → 5,000원)", at(pot, 40, 25)?.row.fee === 1000 && at(pot, 40, 60)?.row.fee === 5000);
check("소파는 크기로 안 갈린다(크기 칸을 보기만)", !sizeMatters(sofa2) && rowForSize(sofa2, { w: 180, h: 80, d: 90, by: "" }) === null);
check("책장(재는 줄) · 서랍장(구간 줄)은 크기가 수수료를 바꾼다", sizeMatters(FEE_ROWS.find((r) => r.name === "책장(책꽂이)")) && sizeMatters(drawer));
check("구간 무리는 서로를 가리킨다(어느 줄에서 시작해도 같은 답)", FEE_ROWS.every((r) => bandGroup(r).every((one) => rowForSize(one.row, { w: 77, h: 77, d: 77, by: "" })?.row.id === rowForSize(r, { w: 77, h: 77, d: 77, by: "" })?.row.id)));
{
  const read = linesFrom(JSON.stringify({ caption_ko: "서랍장", items: [{ name_ko: "서랍장", row: drawer.id, spec_visible: false, count: 1, box: [100, 100, 500, 500], width_cm: 120, height_cm: 80, depth_cm: 45, size_basis: "방문", weight_kg: 20, why_ko: "서랍 4단", confidence: 70 }] }), 0).lines[0];
  check("모델이 다른 구간을 골라도 크기 어림에 맞는 줄로 간다", rowById(read.rowId)?.fee === 4500, rowById(read.rowId)?.spec);
}

// ── ② 모델 답 → 줄
const answer = JSON.stringify({
  caption_ko: "소파와 캐리어, 책장이 있다.",
  items: [
    { name_ko: "2인용 소파", row: sofa2.id, spec_visible: true, count: 1, box: [100, 200, 600, 700], width_cm: 180, height_cm: 85, depth_cm: 90, size_basis: "방문 높이", why_ko: "2인 좌석 · 팔걸이", confidence: 140 },
    { name_ko: "여행용 캐리어", row: "y164", spec_visible: false, count: 2, box: [700, 500, 650, 900], width_cm: 45, height_cm: 70, depth_cm: 28, size_basis: "바닥 타일" },
    { name_ko: "책장", row: shelf.id, spec_visible: true, count: 1, box: [0, 0, 10, 5], width_cm: 120, height_cm: 180, depth_cm: 30, size_basis: "방문 높이" },
    { name_ko: "무언가", row: "y99999", spec_visible: true, count: 1, box: "x", width_cm: 9999, height_cm: null, depth_cm: null, size_basis: "" },
    { name_ko: "上海 화분", row: "none", spec_visible: false, count: null, box: [1, 2, 3], width_cm: null, height_cm: null, depth_cm: null, size_basis: "", why_ko: "화분", confidence: 70 },
  ],
});
const { lines, captionKo } = linesFrom(answer, 0);
check("설명 한 줄", captionKo.startsWith("소파"));
check("다섯 줄", lines.length === 5);
check("소파: 줄 · 1개 · 확신", lines[0].rowId === sofa2.id && lines[0].qty === 1 && lines[0].sure);
check("캐리어: 2개 · 규격 확인 필요", lines[1].qty === 2 && !lines[1].sure);
check("책장(재는 줄): 긴 변 180cm ÷ 50cm 올림 = 4칸", lines[2].qty === 4, String(lines[2].qty));
check("재는 줄은 어림이라 확신이 아니다", lines[2].sure === false);
check("소파 자리 = 천분율 → 비율", JSON.stringify(lines[0].box) === JSON.stringify([0.1, 0.2, 0.6, 0.7]));
check("뒤집힌 상자는 바로잡는다", JSON.stringify(lines[1].box) === JSON.stringify([0.65, 0.5, 0.7, 0.9]));
check("너무 작은 상자 · 꼴 틀린 상자는 버린다", !lines[2].box && !lines[3].box && !lines[4].box);
check("크기 어림과 기준물", lines[0].size?.w === 180 && lines[0].size?.by === "방문 높이");
check("터무니없는 크기는 버린다", lines[3].size === undefined);
check("boxFrom: 0~1000 밖은 잘라 맞춘다", JSON.stringify(boxFrom([-50, 0, 1200, 500])) === JSON.stringify([0, 0, 1, 0.5]));
const cabinet = FEE_ROWS.find((r) => r.name === "찬장(나무)");
check("「폭 30cm 당」 은 가로를 잰다", unitsFromSize(cabinet, { w: 95, h: 200, d: 40, by: "" }) === 4);
check("kg 단위 줄은 크기로 안 셈한다", unitCm(FEE_ROWS.find((r) => r.name.startsWith("폐목재"))) === null);
const wood = FEE_ROWS.find((r) => r.name.startsWith("폐목재"));
check("폐목재는 1kg 당", unitKg(wood) === 1);
check("나무: 40×2×100cm × 0.55 = 4.4kg(어림 무게가 없을 때)", weightOf(wood, { w: 40, h: 100, d: 2, by: "" })?.kg === 4.4 && weightOf(wood, { w: 40, h: 100, d: 2, by: "" })?.from === "size");
check("더미: 사람이 안 잰 크기면 어림 무게가 앞선다(겉 크기 환산은 빈틈까지 센다)", weightOf(wood, { w: 80, h: 20, d: 40, by: "매트리스 폭", kg: 6 })?.kg === 6);
check("사람이 크기를 재면 크기 환산", weightOf(wood, { w: 40, h: 100, d: 2, by: "직접 잼", kg: 6 })?.kg === 4.4);
check("잰 판재 4.4kg → 1kg 당 올림 5칸", unitsFromSize(wood, { w: 40, h: 100, d: 2, by: "직접 잼", kg: 9 }) === 5);
check("사람이 적은 무게가 환산보다 앞선다", unitsFromSize(wood, { w: 40, h: 100, d: 2, by: "", kg: 2.2, kgSet: true }) === 3);
const chand = FEE_ROWS.find((r) => r.name === "샹들리에");
check("비중 모르는 품목은 모델 무게 어림", weightOf(chand, { w: 60, h: 50, d: 60, by: "", kg: 7 })?.from === "guess" && unitsFromSize(chand, { w: 60, h: 50, d: 60, by: "", kg: 7 }) === 7);
check("무게도 크기도 없으면 비운다", unitsFromSize(wood, { w: 40, h: null, d: null, by: "" }) === null);
check("표에 없는 번호는 버린다", lines[3].rowId === null && !lines[3].sure);
check("한자는 걷는다", lines[4].seen === "화분");
check("확신은 0~100 으로 자르고 근거를 남긴다", lines[0].conf === 100 && lines[0].why === "2인 좌석 · 팔걸이", `${lines[0].conf} ${lines[0].why}`);
check("줄을 못 고르면 확신 0 · 근거 없음", lines[4].conf === 0 && lines[4].why === undefined);
check("확신을 안 냈으면 비워 둔다(색은 sure 로)", lines[1].conf === undefined);
check("깨진 JSON 은 빈 장", linesFrom("{", 0).lines.length === 0);

const total = totalOf(lines);
check("합계 = 7,000 + 3,000×2 + 책장 1,500×4", total.won === 19000, String(total.won));
check("수량을 못 정한 줄 둘(없는 번호 둘)", total.open === 2, String(total.open));
check("재는 줄에 칸 수를 넣으면 셈에 든다", lineFee({ ...lines[2], qty: 3 }) === shelf.fee * 3);


// ── ③ 신고서(코드로 그림)
const cellText = (doc, tbl, row, col) => doc.tables.find((t) => t.tbl === tbl)?.cells.find((c) => c.row === row && c.col === col)?.text ?? "";
const person = { name: "홍길동", phone: "010-0000-0000", company: "", address: "○○구 ○○로 1", outDate: "2026-11-10", outPlace: "대문 앞", reportDate: new Date(2026, 10, 6) };
const two = [
  { name: "쇼파(소파)", spec: "2인용", qty: "1", fee: "7,000" },
  { name: "침대(매트리스, 라텍스, 토퍼)", spec: "싱글, 슈퍼싱글 사이즈", qty: "1", fee: "5,000" },
];
const bytes1 = buildBulkyFormHwpx({ ...person, lines: two, total: "12,000", pay: "card" });
const doc1 = openHwpx(bytes1);
const t0 = doc1.tables[0];
check("표 하나 · 19줄 · 6열", doc1.tables.length === 1 && t0.rows === 19 && t0.cols === 6, `${doc1.tables.length} ${t0.rows}x${t0.cols}`);
check("표 너비가 본문 너비 안", TABLE_WIDTH <= 49150);
check("제목", cellText(doc1, 0, 0, 0) === "대형폐기물 배출 신고서");
check("성명 · 전화", cellText(doc1, 0, 2, 1) === "홍길동" && cellText(doc1, 0, 2, 5) === "010-0000-0000");
check("주소", cellText(doc1, 0, 4, 1) === "○○구 ○○로 1");
check("배출내역 머리", cellText(doc1, 0, 5, 1) === "폐기물명" && cellText(doc1, 0, 5, 4) === "수수료");
check("첫 줄", cellText(doc1, 0, 6, 1) === "쇼파(소파)" && cellText(doc1, 0, 6, 2) === "2인용" && cellText(doc1, 0, 6, 3) === "1" && cellText(doc1, 0, 6, 4) === "7,000원");
check("긴 이름은 첫 별칭만", cellText(doc1, 0, 7, 1) === "침대(매트리스)");
check("빈 줄은 「원」", cellText(doc1, 0, 8, 4) === "원" && cellText(doc1, 0, 8, 1) === "");
check("배출요령은 여덟 줄을 덮는다", t0.cells.find((c) => c.row === 6 && c.col === 5)?.rowSpan === 8);
check("배출내역 칸은 머리 · 여덟 줄 · 합계를 덮는다", t0.cells.find((c) => c.row === 5 && c.col === 0)?.rowSpan === 10);
check("합계", /합\s+계/.test(cellText(doc1, 0, 14, 1)) && cellText(doc1, 0, 14, 4) === "12,000원", cellText(doc1, 0, 14, 4));
check("배출예정일 · 장소", cellText(doc1, 0, 15, 1) === "2026-11-10" && cellText(doc1, 0, 15, 5) === "대문 앞");
check("결제방법: 고른 쪽만 ■", cellText(doc1, 0, 16, 0) === "결제방법" && /■ 카드\s+□ 현금/.test(cellText(doc1, 0, 16, 1)), cellText(doc1, 0, 16, 1));
check("결제방법을 안 골랐으면 둘 다 □", /^□ 카드\s+□ 현금$/.test(payText(null)) && /□ 카드\s+■ 현금/.test(payText("cash")));
const oath = cellText(doc1, 0, 17, 0);
check("조례 문구 · 신고일 · 신고인 · 동장 귀하", /폐기물관리조례」에 따라/.test(oath) && /2026년  11월  6일/.test(oath) && /신고인:  홍길동/.test(oath) && /동장 귀하/.test(oath));
check("수입증지 첨부란", cellText(doc1, 0, 18, 0) === "수입증지 첨부란");
check("조례 문구는 구마다 갈아 끼운다", /△△구 폐기물관리조례」 제24조/.test(cellText(openHwpx(buildBulkyFormHwpx({ ...person, lines: two, oath: "「△△구 폐기물관리조례」 제24조에 따라 대형폐기물 배출을 신고합니다." })), 0, 17, 0)));
const tableHeight = Number(/<hp:sz width="\d+" widthRelTo="ABSOLUTE" height="(\d+)"/.exec(doc1.sections[0])?.[1]);
check("표 높이가 A4 본문(약 72,800) 안", tableHeight > 0 && tableHeight < 70000, String(tableHeight));
const secCnt = (doc) => Number(/<hh:head [^>]*?secCnt="(\d+)"/.exec(doc.header)?.[1]);
check("머리의 구역 수 = 본문 구역 수(다르면 한글이 손상으로 거절)", secCnt(doc1) === doc1.sectionNames.length, String(secCnt(doc1)));
check("줄 배치 캐시를 적지 않는다", !doc1.sections[0].includes("linesegarray"));
check("mimetype 이 맨 앞", new TextDecoder().decode(bytes1.subarray(30, 38)) === "mimetype");

const blank = openHwpx(buildBulkyFormHwpx({ name: "", phone: "", company: "", address: "", outDate: "", outPlace: "", reportDate: null, lines: [] }));
check("빈 신고서: 날짜 줄은 손으로 쓰게 남긴다", /년\s+월\s+일/.test(cellText(blank, 0, 17, 0)));
check("빈 신고서: 합계 칸은 「원」 만", cellText(blank, 0, 14, 4) === "원");

const many = Array.from({ length: 11 }, (_, i) => ({ name: `품목${i + 1}`, spec: "", qty: "1", fee: "1,000" }));
const doc2 = openHwpx(buildBulkyFormHwpx({ ...person, lines: many }));
check("열한 줄이면 두 쪽(표 둘)", doc2.tables.length === 2);
check("둘째 쪽 첫 줄 = 아홉째 품목", cellText(doc2, 1, 6, 1) === "품목9");
check("둘째 쪽은 새 쪽에서", /pageBreak="1"/.test(doc2.sections[0]));
check("formName: 긴 괄호 안내는 뺀다", formName("헬륨가스통 (가스 완전히 뺀 상태만 가능)") === "헬륨가스통");
check("formSpec: 덧붙이는 줄은 「…당 추가」", formSpec(FEE_ROWS.find((r) => r.id === "y275")) === "100ℓ당 추가");
check("formSpec: 짧은 괄호는 둔다", formSpec(FEE_ROWS.find((r) => r.id === "y42")).includes("(다리포함)"));
check("formName: 별칭 하나 · 「제품」 뺌", formName("장식장(진열장, 거실장, 문갑 등) - 유리 포함 제품") === "장식장(진열장) - 유리 포함");


console.log(`\n${checked}개 중 ${checked - problems.length}개 통과`);
if (problems.length > 0) {
  for (const p of problems) console.log(`FAIL ${p}`);
  process.exit(1);
}
