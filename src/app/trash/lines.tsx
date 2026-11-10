"use client";

import { useEffect, useRef, useState } from "react";
import {
  BAND_SIDE_KO,
  lineFee,
  rowById,
  rowForSize,
  sizeMatters,
  searchRows,
  siblings,
  totalOf,
  densityOf,
  kgFromSize,
  unitCm,
  unitKg,
  unitsFromSize,
  weightOf,
  unitText,
  won,
  type BulkyLine,
  type BulkySize,
  type FeeRow,
} from "@/core/bulky/fees";

/**
 * 신고서 줄 고치기. 민원인 화면과 창구 화면이 같이 쓴다.
 *
 * 모델이 고른 줄은 회색 글자, 사람이 손댄 줄은 검정 글자다. 규격이 사진으로 안 정해지는 줄과
 * 재는 줄은 노란 테두리로 「확인」 을 단다. 금액은 늘 표에서 코드가 셈한다(고칠 칸이 없다).
 * 크기는 어림이다. 사람이 고치면 칸 수를 다시 셈한다(cm 단위 줄만).
 */

export type LinePatch = Partial<BulkyLine>;

/** 한 줄을 고친 새 줄 목록. 사람이 손댔으니 `touched`. */
export function patchLine(lines: BulkyLine[], key: string, patch: LinePatch): BulkyLine[] {
  return lines.map((line) => (line.key === key ? { ...line, ...patch, touched: true } : line));
}

export function Lines({
  lines,
  onChange,
  selected = null,
  onSelect,
}: {
  lines: BulkyLine[];
  onChange: (next: BulkyLine[]) => void;
  selected?: string | null;
  onSelect?: (key: string | null) => void;
}) {
  const [adding, setAdding] = useState(false);
  const total = totalOf(lines);

  return (
    <div className="tr-lines">
      {lines.length === 0 && <p className="tr-empty">아직 품목이 없어요. 아래 「품목 더하기」 로 찾아 넣을 수 있어요.</p>}
      {lines.map((line, i) => (
        <LineCard
          key={line.key}
          line={line}
          no={i + 1}
          selected={selected === line.key}
          onSelect={onSelect ? () => onSelect(line.key) : undefined}
          onPatch={(patch) => onChange(patchLine(lines, line.key, patch))}
          onDrop={() => onChange(lines.filter((l) => l.key !== line.key))}
        />
      ))}

      {adding ? (
        <Finder
          onPick={(row) => {
            onChange([
              ...lines,
              { key: `h${Date.now().toString(36)}`, rowId: row.id, seen: row.name, qty: row.kind === "per" ? null : 1, sure: true, photo: -1, touched: true },
            ]);
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      ) : (
        <button type="button" className="tr-add" onClick={() => setAdding(true)}>
          ＋ 품목 더하기
        </button>
      )}

      <div className="tr-total">
        <span>수수료 합계</span>
        <strong>{won(total.won)}원</strong>
      </div>
      {total.open > 0 && <p className="tr-open">수량을 못 정한 줄 {total.open}개는 합계에 넣지 않았어요.</p>}
    </div>
  );
}

/** 고른 줄을 바꿀 때의 수량. 재는 줄이면 크기 어림으로 다시 셈한다. */
function pickPatch(line: BulkyLine, row: FeeRow): LinePatch {
  return { rowId: row.id, sure: row.kind !== "per", qty: row.kind === "per" ? unitsFromSize(row, line.size) : (line.qty ?? 1) };
}

/** 다른 품목으로 바꿀 때. 크기 구간으로 갈리는 품목이면 지금 크기에 맞는 구간 줄로 간다. 사람이 잰 크기가 아니면 규격 확인을 남긴다. */
function swapPatch(line: BulkyLine, row: FeeRow): LinePatch {
  const fit = rowForSize(row, line.size);
  if (!fit) return pickPatch(line, row);
  return { ...pickPatch(line, fit.row), sure: line.size?.by === "직접 잼" };
}

/** 찾기 칸의 첫 글자. 고른 줄이 있으면 그 품목 이름(괄호 · 덧말 앞까지), 없으면 사진에서 본 이름. */
function finderSeed(line: BulkyLine, row: FeeRow | null): string {
  return row ? row.name.replace(/\s*[(（,-].*$/, "").trim() : line.seen;
}

export function LineCard({
  line,
  no,
  selected = false,
  onSelect,
  onPatch,
  onDrop,
  scroll = true,
}: {
  line: BulkyLine;
  no: number;
  selected?: boolean;
  /** 고르면 목록에서 이 카드로 스크롤. 크게 보기의 상세 칸에서는 끈다(위의 확대 사진이 밀려 올라간다). */
  scroll?: boolean;
  onSelect?: () => void;
  onPatch: (patch: LinePatch) => void;
  onDrop?: () => void;
}) {
  const row = rowById(line.rowId);
  const [open, setOpen] = useState(false);
  const [finding, setFinding] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const fee = lineFee(line);
  const options = row ? siblings(row) : [];
  const guessed = row?.kind === "per" && line.qty !== null && !line.sure;
  const needs = !row
    ? "품목을 골라 주세요"
    : line.qty === null
      ? "재서 수량을 넣어 주세요"
      : guessed
        ? `어림 ${unitKg(row!) ? "무게" : "크기"}로 셈했어요. 재서 고쳐 주세요`
        : !line.sure
          ? "규격을 확인해 주세요"
          : "";

  useEffect(() => {
    if (selected && scroll) ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [selected, scroll]);

  return (
    <div
      ref={ref}
      className={`tr-line${needs ? " is-open" : ""}${line.touched ? " is-touched" : ""}${selected ? " is-selected" : ""}`}
      onClick={onSelect}
    >
      <div className="tr-line-head">
        <span className="tr-no">{no}</span>
        <div className="tr-line-name">
          <b>{row ? row.name : line.seen}</b>
          {row && line.seen && !line.touched && <small>사진: {line.seen}</small>}
        </div>
        {onDrop && (
          <button
            type="button"
            className="tr-x"
            aria-label="이 줄 빼기"
            onClick={(e) => {
              e.stopPropagation();
              onDrop();
            }}
          >
            ×
          </button>
        )}
      </div>

      {row ? (
        <button type="button" className="tr-spec" onClick={() => setOpen((v) => !v)}>
          {row.spec || "규격 없음"} <span aria-hidden>{options.length > 1 ? (open ? "▴" : "▾") : ""}</span>
        </button>
      ) : null}
      {row && open && options.length > 1 && (
        <div className="tr-chips">
          {options.map((o) => (
            <button
              type="button"
              key={o.id}
              className={`tr-chip${o.id === row.id ? " on" : ""}`}
              onClick={() => {
                onPatch(pickPatch(line, o));
                setOpen(false);
              }}
            >
              {o.spec || "규격 없음"} · {won(o.fee)}원{o.kind === "per" ? " /단위" : ""}
            </button>
          ))}
        </div>
      )}

      <SizeRow line={line} row={row} onPatch={onPatch} />

      <div className="tr-line-foot">
        <Qty line={line} row={row} onQty={(qty) => onPatch({ qty, sure: true })} />
        <span className="tr-fee">{fee === null ? "—" : `${won(fee)}원`}</span>
      </div>

      {needs && <p className="tr-needs">{needs}</p>}
      {(!row || finding) && (
        <Finder
          initial={finderSeed(line, row)}
          onPick={(r) => {
            onPatch(swapPatch(line, r));
            setFinding(false);
          }}
          onClose={row ? () => setFinding(false) : undefined}
        />
      )}
      {row && !finding && (
        <button type="button" className="tr-link" onClick={() => setFinding(true)}>
          다른 품목으로 바꾸기
        </button>
      )}
    </div>
  );
}

/** 크기 칸. 어림값을 회색으로 보여 주고, 고치면 「직접 잼」. cm 단위 줄이면 칸 수를 다시 셈한다. */
function SizeRow({ line, row, onPatch }: { line: BulkyLine; row: FeeRow | null; onPatch: (patch: LinePatch) => void }) {
  const size = line.size;
  const base = (): BulkySize => ({ w: size?.w ?? null, h: size?.h ?? null, d: size?.d ?? null, by: size?.by ?? "", kg: size?.kg ?? null, kgSet: size?.kgSet });
  const apply = (next: BulkySize) => {
    const units = row ? unitsFromSize(row, next) : null;
    if (units !== null) return onPatch({ size: next, qty: units, sure: true });
    // 크기 구간 줄: 잰 크기에 맞는 규격 줄로 옮긴다(금액이 따라 바뀐다).
    const fit = row ? rowForSize(row, next) : null;
    onPatch(fit ? { size: next, rowId: fit.row.id, sure: true } : { size: next });
  };
  const set = (key: "w" | "h" | "d", text: string) => {
    const n = Number(text.replace(/[^\d]/g, ""));
    apply({ ...base(), by: "직접 잼", [key]: n > 0 ? n : null });
  };
  const setKg = (text: string) => {
    const n = Number(text.replace(/[^\d.]/g, ""));
    apply({ ...base(), kg: n > 0 ? Math.round(n * 10) / 10 : null, kgSet: n > 0 });
  };
  const measured = size?.by === "직접 잼";
  const fit = row ? rowForSize(row, size) : null;
  // 크기가 수수료를 안 바꾸는 품목: 고칠 칸 없이 어림만 한 줄로 보인다.
  if (row && !sizeMatters(row)) {
    const sides = size ? [size.w, size.d, size.h].map((n) => (n === null ? "?" : String(n))) : [];
    const known = sides.some((n) => n !== "?");
    return (
      <p className="tr-size-flat">
        {known ? `크기 ${measured ? "" : "≈ "}${sides.join("×")}cm · ` : ""}이 품목은 크기로 수수료가 바뀌지 않아요
      </p>
    );
  }
  const kgRow = row ? unitKg(row) : null;
  const weight = weightOf(row, size);
  const density = row ? densityOf(row) : null;
  const converted = kgFromSize(row, size);
  const weightNote =
    weight?.from === "set"
      ? "잰 무게"
      : weight?.from === "size" && density
        ? `크기로 환산 · ${density.what} 비중 ${density.gcm3}`
        : weight
          ? `무게 어림${converted ? ` · 크기로 환산하면 최대 ${converted}kg` : ""}`
          : "무게를 적어 주세요";
  return (
    <div className={`tr-size${measured ? " is-measured" : ""}`}>
      <span className="tr-size-label">
        크기 {measured ? "(잼)" : size ? `(어림 · ${size.by})` : "(없음)"}
      </span>
      <div className="tr-size-cells">
        {(
          [
            ["w", "가로"],
            ["d", "깊이"],
            ["h", "높이"],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            <span>{label}</span>
            <input inputMode="numeric" value={size?.[key] ?? ""} placeholder="—" onChange={(e) => set(key, e.target.value)} onClick={(e) => e.stopPropagation()} />
            <span>cm</span>
          </label>
        ))}
      </div>
      {kgRow && (
        <div className={`tr-weight${weight?.from === "set" ? " is-measured" : ""}`}>
          <label>
            <span>무게</span>
            <input
              inputMode="decimal"
              value={weight?.from === "set" ? (size?.kg ?? "") : (weight?.kg ?? "")}
              placeholder="—"
              onChange={(e) => setKg(e.target.value)}
              onClick={(e) => e.stopPropagation()}
            />
            <span>kg</span>
          </label>
          <small>{weightNote}</small>
        </div>
      )}
      {row && unitCm(row) && <small className="tr-size-note">{unitCm(row)}cm 당 · 올림으로 칸을 셈해요 · 크기를 고치면 칸 수와 금액이 따라 바뀌어요</small>}
      {fit && (
        <small className="tr-size-note">
          {BAND_SIDE_KO[fit.side]} {fit.value}
          {fit.side === "inch" ? "인치" : "cm"}
          {fit.row.id === row?.id ? " → 규격을 코드가 골랐어요 · 크기를 고치면 규격과 금액이 따라 바뀌어요" : " · 고른 규격과 달라요. 크기를 고치면 규격을 다시 골라요"}
          {fit.over ? " · 표의 가장 큰 구간을 넘었어요. 넘는 만큼은 「품목 더하기」 로 추가 줄을 넣어 주세요" : ""}
        </small>
      )}
      {kgRow && <small className="tr-size-note">{kgRow}kg 당 · 올림으로 칸을 셈해요</small>}
    </div>
  );
}

function Qty({ line, row, onQty }: { line: BulkyLine; row: FeeRow | null; onQty: (qty: number | null) => void }) {
  const unit = row ? unitText(row) : "";
  if (unit) {
    return (
      <label className="tr-unit">
        <input
          inputMode="numeric"
          value={line.qty ?? ""}
          placeholder="몇"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            const n = Number(e.target.value.replace(/[^\d]/g, ""));
            onQty(n > 0 ? n : null);
          }}
        />
        <span>칸 ({unit})</span>
      </label>
    );
  }
  const qty = line.qty ?? 1;
  return (
    <div className="tr-step">
      <button type="button" aria-label="하나 빼기" onClick={() => onQty(Math.max(1, qty - 1))}>
        −
      </button>
      <span>{qty}개</span>
      <button type="button" aria-label="하나 더하기" onClick={() => onQty(Math.min(99, qty + 1))}>
        ＋
      </button>
    </div>
  );
}

export function Finder({ initial = "", onPick, onClose }: { initial?: string; onPick: (row: FeeRow) => void; onClose?: () => void }) {
  const [query, setQuery] = useState(() => firstWord(initial));
  const found = searchRows(query);
  return (
    <div className="tr-finder" onClick={(e) => e.stopPropagation()}>
      <div className="tr-finder-bar">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="품목 이름(예: 소파, 캐리어)" />
        {onClose && (
          <button type="button" onClick={onClose}>
            닫기
          </button>
        )}
      </div>
      {query && found.length === 0 && <p className="tr-empty">표에 그 이름이 없어요. 다른 이름으로 찾아 보세요.</p>}
      <div className="tr-found">
        {found.map((row) => (
          <button type="button" key={row.id} onClick={() => onPick(row)}>
            <span>
              {row.name}
              {row.spec ? <small> · {row.spec}</small> : null}
            </span>
            <b>{won(row.fee)}원</b>
          </button>
        ))}
      </div>
    </div>
  );
}

/** 사진에서 본 이름의 마지막 낱말(「2인용 패브릭 소파」 → 「소파」). 찾기 칸의 첫 글자로 둔다. */
function firstWord(seen: string): string {
  const words = seen.trim().split(/\s+/);
  return words[words.length - 1] ?? "";
}
