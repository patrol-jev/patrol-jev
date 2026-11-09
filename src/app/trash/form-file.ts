"use client";

import { buildBulkyFormHwpx, type BulkyFormInput, type Pay } from "@/core/hwpx/bulky-form";
import { formSpec, lineFee, rowById, totalOf, won, type BulkyLine } from "@/core/bulky/fees";

/** 신고서에 적는 사람 칸. 이 브라우저에서 양식에 적고 끝난다. 서버로 보내지 않는다. */
export interface Person {
  name: string;
  phone: string;
  company: string;
  address: string;
  outDate: string;
  outPlace: string;
}

export const EMPTY_PERSON: Person = { name: "", phone: "", company: "", address: "", outDate: "", outPlace: "" };

/** 신고서에 실을 줄. 품목을 못 고른 줄과 수량을 못 정한 줄은 빼고, 빠진 수를 같이 돌려준다. */
export function formLines(lines: BulkyLine[]): { rows: BulkyFormInput["lines"]; skipped: number } {
  const rows: BulkyFormInput["lines"] = [];
  let skipped = 0;
  for (const line of lines) {
    const row = rowById(line.rowId);
    const fee = lineFee(line);
    if (!row || fee === null || line.qty === null) {
      skipped += 1;
      continue;
    }
    rows.push({ name: row.name, spec: formSpec(row), qty: String(line.qty), fee: won(fee) });
  }
  return { rows, skipped };
}

/** 신고서를 그려 내려받게 한다. 여덟 줄이 넘으면 같은 파일 안에서 쪽을 나눈다. 돌려주는 것은 쪽 수. */
export async function downloadForm(person: Person, lines: BulkyLine[], dated: boolean, tag: string, pay: Pay | null = null): Promise<number> {
  const { rows } = formLines(lines);
  const total = totalOf(lines).won;
  const bytes = buildBulkyFormHwpx({ ...person, reportDate: dated ? new Date() : null, lines: rows, total: rows.length ? won(total) : "", pay });
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/octet-stream" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `대형폐기물_배출신고서_${tag}.hwpx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return Math.max(1, Math.ceil(rows.length / 8));
}
