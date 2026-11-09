"use client";

import { useEffect, useRef, useState } from "react";
import { rowById, type BulkyLine } from "@/core/bulky/fees";

/**
 * 사진 위 레이어. 앞 단계가 찾은 물건마다 테두리와 번호표를 얹는다.
 * 테두리를 누르면 그 줄을 고른다(`onSelect`). 고른 줄은 진하게, 확인이 남은 줄은 노랗게.
 * 「크게」 는 화면 가득(`PhotoBoard`), 거기서 「테두리 숨기기」 로 원본만 본다.
 * 고른 테두리는 그 자리만 잘라 크게 보여 준다(`BoxCrop`).
 */

export function lineNo(lines: BulkyLine[], key: string): number {
  return lines.findIndex((l) => l.key === key) + 1;
}

export function LayeredPhoto({
  src,
  photo,
  lines,
  selected,
  onSelect,
  onOpen,
  big = false,
  bare = false,
}: {
  src: string;
  photo: number;
  lines: BulkyLine[];
  selected: string | null;
  onSelect: (key: string) => void;
  onOpen?: () => void;
  big?: boolean;
  /** 테두리 없이 원본만. */
  bare?: boolean;
}) {
  const mine = bare ? [] : lines.filter((l) => l.photo === photo && l.box);
  return (
    <div className={`tr-layers${big ? " is-big" : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={`사진 ${photo + 1}`} draggable={false} />
      {mine.map((line) => {
        const [x0, y0, x1, y1] = line.box!;
        const open = !rowById(line.rowId) || line.qty === null || !line.sure;
        const low = !line.touched && (!rowById(line.rowId) || (line.conf !== undefined && line.conf < 50));
        return (
          <button
            type="button"
            key={line.key}
            className={`tr-box${selected === line.key ? " on" : ""}${open ? " is-open" : ""}${low ? " is-low" : ""}`}
            style={{ left: `${x0 * 100}%`, top: `${y0 * 100}%`, width: `${(x1 - x0) * 100}%`, height: `${(y1 - y0) * 100}%` }}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(line.key);
            }}
            aria-label={`${lineNo(lines, line.key)}번 ${rowById(line.rowId)?.name ?? line.seen}`}
          >
            <span className="tr-tag">
              <b>{lineNo(lines, line.key)}</b>
              {rowById(line.rowId)?.name.replace(/\(.*$/, "") ?? line.seen}
            </span>
          </button>
        );
      })}
      {onOpen && (
        <button
          type="button"
          className="tr-zoom"
          aria-label="크게 보기"
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
        >
          ⤢ 크게
        </button>
      )}
    </div>
  );
}

/**
 * 테두리 자리만 잘라 크게. 둘레를 조금(`PAD`) 남겨 무엇 옆에 있었는지 보이게 한다.
 * 누르면 화면 너비만큼 더 크게 / 다시 작게.
 */
const PAD = 0.12;

export function BoxCrop({ src, box }: { src: string; box: [number, number, number, number] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const el = canvas.current;
      if (!el) return;
      const [x0, y0, x1, y1] = box;
      const padX = (x1 - x0) * PAD;
      const padY = (y1 - y0) * PAD;
      const sx = Math.max(0, x0 - padX) * img.naturalWidth;
      const sy = Math.max(0, y0 - padY) * img.naturalHeight;
      const sw = Math.min(1, x1 + padX) * img.naturalWidth - sx;
      const sh = Math.min(1, y1 + padY) * img.naturalHeight - sy;
      el.width = Math.round(sw);
      el.height = Math.round(sh);
      const ctx = el.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, el.width, el.height);
      // 테두리 자리를 옅게 표시한다(둘레와 가르려고).
      ctx.strokeStyle = "rgba(61, 220, 151, 0.9)";
      ctx.lineWidth = Math.max(2, el.width / 200);
      ctx.strokeRect((x0 * img.naturalWidth - sx), (y0 * img.naturalHeight - sy), (x1 - x0) * img.naturalWidth, (y1 - y0) * img.naturalHeight);
    };
    img.src = src;
  }, [src, box]);
  return (
    <button type="button" className={`tr-crop${wide ? " is-wide" : ""}`} onClick={() => setWide((v) => !v)} aria-label={wide ? "작게" : "더 크게"}>
      <canvas ref={canvas} />
      <span>{wide ? "작게" : "더 크게"}</span>
    </button>
  );
}

/** 사진 띠 + 큰 사진 하나. 「크게」 는 화면 가득, 고른 테두리는 잘라서 크게. */
export function PhotoBoard({
  frames,
  lines,
  selected,
  onSelect,
  renderDetail,
  crop = true,
}: {
  frames: string[];
  lines: BulkyLine[];
  selected: string | null;
  onSelect: (key: string | null) => void;
  renderDetail: (key: string) => React.ReactNode;
  /** 고른 테두리를 사진 아래 잘라 크게 보일까. 창구 화면은 왼쪽 띠에 따로 둔다. */
  crop?: boolean;
}) {
  const [at, setAt] = useState(0);
  const [full, setFull] = useState(false);
  const [bare, setBare] = useState(false);
  const chosen = lines.find((l) => l.key === selected) ?? null;
  const selectedPhoto = chosen?.photo ?? -1;
  const shown = selectedPhoto >= 0 && selectedPhoto < frames.length ? selectedPhoto : Math.min(at, frames.length - 1);
  if (frames.length === 0) return null;

  const pick = (i: number) => {
    setAt(i);
    onSelect(null);
  };

  return (
    <>
      <LayeredPhoto src={frames[shown]} photo={shown} lines={lines} selected={selected} onSelect={onSelect} onOpen={() => setFull(true)} />
      <p className="tr-layer-hint">테두리를 누르면 그 품목으로 가요. 「크게」 는 화면 가득, 원본만 보기도 거기서.</p>
      {frames.length > 1 && (
        <div className="tr-thumbs">
          {frames.map((src, i) => (
            <button type="button" key={i} className={`tr-thumb${i === shown ? " on" : ""}`} onClick={() => pick(i)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`사진 ${i + 1}`} />
            </button>
          ))}
        </div>
      )}
      {full && (
        <div className={`tr-full${chosen ? " has-sheet" : ""}`} role="dialog" aria-label="사진 크게 보기">
          <div className="tr-full-bar">
            <button type="button" className={`tr-full-chip${bare ? " on" : ""}`} onClick={() => setBare((v) => !v)}>
              {bare ? "테두리 보이기" : "테두리 숨기기(원본)"}
            </button>
            {frames.length > 1 &&
              frames.map((_, i) => (
                <button type="button" key={i} className={`tr-full-chip${i === shown ? " on" : ""}`} onClick={() => pick(i)}>
                  {i + 1}
                </button>
              ))}
            <button type="button" className="tr-full-x" onClick={() => setFull(false)} aria-label="닫기">
              ×
            </button>
          </div>
          <div className="tr-full-stage" onClick={() => onSelect(null)}>
            <LayeredPhoto src={frames[shown]} photo={shown} lines={lines} selected={selected} onSelect={onSelect} big bare={bare} />
          </div>
          {chosen && (
            <div className="tr-sheet">
              {chosen.box && chosen.photo >= 0 && frames[chosen.photo] && <BoxCrop src={frames[chosen.photo]} box={chosen.box} />}
              {renderDetail(chosen.key)}
            </div>
          )}
        </div>
      )}
      {!full && crop && chosen?.box && chosen.photo >= 0 && frames[chosen.photo] && (
        <div className="tr-crop-inline">
          <BoxCrop src={frames[chosen.photo]} box={chosen.box} />
        </div>
      )}
    </>
  );
}
