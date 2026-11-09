import type { Shape } from "../eyes";
import { PICKABLE_IDS, vocabText } from "./fees";

/**
 * 대형폐기물 신고에서 모델에게 묻는 것은 전부 이 파일 한 장에 있다.
 *
 * 모델은 닫힌 어휘(수수료 표의 줄 번호) 가운데 **본 물건에 맞는 줄**을 고르고, 본 개수를 세고,
 * 사진 속 자리(테두리)와 크기 어림(cm)을 적는다. 금액은 묻지 않는다. 표에서 코드가 찾는다(`fees.ts`).
 *
 * 크기는 **어림이다.** 사진 속 기준물(문 · 바닥 타일 · 콘센트 등)에 견준 값이라
 * 화면은 늘 「어림」 으로 보이고 노란 테두리를 단다. 사람이 재서 고치는 칸이다. 칸 수는 코드가 그 값으로 셈한다.
 */

const nullableInt = { type: ["integer", "null"] };

export const BULKY_SHAPE: Shape = {
  name: "bulky_items",
  schema: {
    type: "object",
    properties: {
      caption_ko: { type: "string" },
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name_ko: { type: "string" },
            row: { type: "string", enum: [...PICKABLE_IDS, "none"] },
            spec_visible: { type: "boolean" },
            count: nullableInt,
            box: { type: "array", items: { type: "integer" } },
            width_cm: nullableInt,
            height_cm: nullableInt,
            depth_cm: nullableInt,
            size_basis: { type: "string" },
            weight_kg: { type: ["number", "null"] },
            why_ko: { type: "string" },
            confidence: { type: "integer" },
          },
          required: ["name_ko", "row", "spec_visible", "count", "box", "width_cm", "height_cm", "depth_cm", "size_basis", "weight_kg", "why_ko", "confidence"],
          additionalProperties: false,
        },
      },
    },
    required: ["caption_ko", "items"],
    additionalProperties: false,
  },
};

/** 표가 길어 지시문은 한 번만 만든다. */
let cached: string | null = null;

export function bulkyVisionSystem(): string {
  if (cached) return cached;
  cached = `You look at one photo that a resident took of household items they want to throw away as bulky waste. For each item you match one line of a fixed fee table, mark where it is in the photo, and estimate its size. You do not estimate prices, give advice, or describe anything else.

Return JSON only, in the given shape.

caption_ko. One plain Korean sentence saying what items are in the frame.

items. One entry for each separate item that is clearly being thrown away: furniture, appliances, mattresses, bags, exercise equipment, and similar. Skip walls, floors, doors that are still mounted, people, cars, carts or bicycles that someone is using, and small things that go in ordinary trash bags. If the same kind of item appears several times, list it once and count it. A set that is sold and used as one piece (a bed frame with its headboard attached, a desk with its fixed drawers) is one item. For each entry:
- name_ko: a short Korean noun for what you see, e.g. "2인용 패브릭 소파", "여행용 캐리어".
- row: the id of the one table line below whose item name matches what you see. Among lines with the same item name, pick the size line that fits what you see and your size estimate. Use "none" if no line names this kind of item. Never pick a line just because it is the cheapest or the most common.
- spec_visible: true only if the chosen size line is decided by something plainly visible (number of seats, number of drawers, with or without glass, material). false if it depends on a measurement, even one you estimated.
- count: how many separate pieces of this item you can see. null if they cannot be counted.
- box: [x_min, y_min, x_max, y_max] of the item in the photo, in thousandths of the image width and height (0 to 1000, origin top left). If the item appears several times, the box around all of them.
- width_cm, height_cm, depth_cm: your best estimate of the item's outer size in centimetres: width is the longest horizontal side as it stands, height is vertical, depth is the other horizontal side. Compare with things of known size in the frame: a door is about 200 cm tall and 80 to 90 cm wide, a wall socket about 12 cm, a floor tile often 30 or 60 cm, a standard single mattress 100 x 200 cm, a chair seat about 45 cm high, a person about 165 cm. Always give a number when the item is visible enough to judge; null only when the side cannot be seen at all.
- size_basis: a few Korean words naming what you compared with, e.g. "방문 높이", "바닥 타일", "일반 의자 크기". "기준물 없음" if nothing helped.
- weight_kg: your best estimate of the total weight in kilograms of all pieces of this item together, judged from its size and the material you see (solid wood, particle board, metal, glass, plastic, fabric). For a pile of loose pieces, estimate the pieces, not the empty space between them. null only if you cannot judge at all.
- why_ko: the visible cue that decided the chosen line, in at most 20 Korean characters, e.g. "3인 좌석 · 팔걸이", "서랍 4단 · 유리 없음", "문짝 2개 · 높이 180cm 어림". Only what is in the photo. "" if row is "none".
- confidence: 0 to 100, how sure you are that the chosen row (item and size line) is right for this item. Below 50 when the item is partly hidden, the size line depends on a measurement you only estimated, or two lines fit about equally. 0 if row is "none".

Fee table lines (id: item · size):
${vocabText()}`;
  return cached;
}
