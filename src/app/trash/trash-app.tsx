"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { lineFee, rowById, totalOf, unitText, won, type BulkyLine, type FeeRow } from "@/core/bulky/fees";
import type { BulkyEntry } from "@/core/bulky/entry";
import { IMAGE_ACCEPT, preparePhotos, toBase64 } from "@/ui/photo";
import { downloadForm, EMPTY_PERSON } from "./form-file";
import { BoxCrop } from "./layers";
import { Finder, LineCard, patchLine } from "./lines";

/**
 * 대형폐기물 신고 · 주민 화면(`/trash`). 사진 한 장으로 신고서(.hwpx)까지.
 *
 * 한 화면에서 스크롤 없이 한 단계씩 간다.
 *   ① 고르기: 글 없이 귀여운 의자 단추 하나. 누르면 폰이 「사진 찍기 · 보관함」 을 묻는다.
 *   ② 읽기: 고른 사진 위로 훑는 줄이 지나간다.
 *   ③ 보기: 사진 위 레이어. 물건마다 테두리(확신이 낮으면 빨강 · 중간이면 노랑) 안에
 *      기계가 본 것(크기 어림 · 근거 · 고른 규격 · 금액 셈)을 적는다. 사진만 봐도 왜 얼마인지 보이게.
 *      테두리나 아래 칩을 누르면 그 줄을 고치는 판이 뜬다. 아래 합계와 「→」.
 *      여기서 끝난다. 아래 hwpx 단추 하나로 신고서를 받는다(빈 칸 양식 · 줄과 합계만 · 이름 칸은 손으로).
 * 마지막 한 건은 이 기기(localStorage)에 둔다. 처음 화면 아래 작은 사진으로 이어 볼 수 있다.
 */

/** 마지막 한 건을 이 기기에 남기는 자리. */
const KEY = "patrol-jev:trash:last";
const MAX_PHOTOS = 4;

type Step = "pick" | "read" | "see";
const STEPS: Step[] = ["pick", "read", "see"];

interface Saved {
  entry: BulkyEntry;
}

type Sheet = { kind: "line"; key: string } | { kind: "add" } | null;

function readSaved(): Saved | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Saved | null;
    if (!value || Date.now() - value.entry.at > 3 * 86_400_000) return null;
    return value;
  } catch {
    return null;
  }
}

/** 테두리 색. 사람이 손댄 줄은 초록, 못 고른 줄과 확신 50 아래는 빨강, 80 아래는 노랑. */
type Tone = "ok" | "mid" | "low";
function toneOf(line: BulkyLine): Tone {
  if (!rowById(line.rowId)) return "low";
  if (line.touched) return "ok";
  const conf = line.conf ?? (line.sure ? 85 : 60);
  return conf >= 80 ? "ok" : conf >= 50 ? "mid" : "low";
}

/** 레이어에 적는 금액 셈 한 줄. 「1,500 × 4칸 = 6,000원」. */
function feeMath(line: BulkyLine, row: FeeRow | null): string {
  if (!row) return "표에서 못 찾음";
  const fee = lineFee(line);
  if (fee === null) return "재야 셈해요";
  if (row.kind === "per") return `${won(row.fee)} × ${line.qty}칸 = ${won(fee)}원`;
  return (line.qty ?? 1) > 1 ? `${won(row.fee)} × ${line.qty} = ${won(fee)}원` : `${won(fee)}원`;
}

function shortName(line: BulkyLine, row: FeeRow | null): string {
  return row ? row.name.replace(/\s*\(.*$/, "") : line.seen;
}

function sizeText(line: BulkyLine): string {
  const s = line.size;
  if (!s) return "";
  const sides = [s.w, s.d, s.h].map((n) => (n === null ? "?" : String(n)));
  if (sides.every((n) => n === "?")) return s.kg ? `≈ ${s.kg}kg` : "";
  return `${s.by === "직접 잼" ? "" : "≈ "}${sides.join("×")}cm`;
}

export default function TrashApp() {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [step, setStep] = useState<Step>("pick");
  const [phase, setPhase] = useState(0);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [shown, setShown] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // 이 기기에 남긴 마지막 건을 처음 한 번 옮겨 오는 자리다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaved(readSaved());
  }, []);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(""), 5000);
    return () => clearTimeout(t);
  }, [error]);

  const keep = (next: Saved | null) => {
    setSaved(next);
    try {
      if (next) window.localStorage.setItem(KEY, JSON.stringify(next));
      else window.localStorage.removeItem(KEY);
    } catch {
      // 저장이 막힌 브라우저에서도 화면은 그대로 돈다.
    }
  };

  async function pick(files: File[]) {
    if (files.length === 0) return;
    setError("");
    setSheet(null);
    setDone(false);
    const first = URL.createObjectURL(files[0]);
    setPreview(first);
    setPhase(0);
    setStep("read");
    try {
      const prepared = await preparePhotos(files.slice(0, MAX_PHOTOS), 1024, 0);
      if (prepared.photos.length === 0) throw new Error(prepared.failed[0]?.why ?? "사진을 열지 못했어요.");
      const photos = await Promise.all(prepared.photos.map(async (p) => ({ index: p.index, data: await toBase64(p.blob), mediaType: p.mediaType })));
      setPhase(1);
      const response = await fetch("/api/trash/read", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ photos }),
      });
      const body = (await response.json().catch(() => ({}))) as { entry?: BulkyEntry; error?: string };
      if (response.status === 503) {
        // 읽을 키가 없는 자리(설치만 한 컴퓨터). 사진은 이 브라우저에 있으니 그대로 띄우고, 품목은 「＋」 로 사람이 고른다.
        keep({ entry: { no: String(Date.now()).slice(-6), at: Date.now(), thumbs: photos.map((p) => `data:${p.mediaType};base64,${p.data}`), captions: [], lines: [] } });
        setError(body.error ?? "사진을 읽을 키가 없어요. 품목은 ＋ 로 직접 골라 주세요.");
      } else {
        if (!response.ok || !body.entry) throw new Error(body.error ?? "사진을 읽지 못했어요.");
        keep({ entry: body.entry });
      }
      setShown(0);
      setStep("see");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "사진을 읽지 못했어요.");
      setStep("pick");
    } finally {
      URL.revokeObjectURL(first);
      setPreview(null);
      if (input.current) input.current.value = "";
    }
  }

  /** 고친 줄은 이 기기에만 남는다. 서버로 보내지 않는다. */
  function changeLines(lines: BulkyLine[]) {
    if (!saved) return;
    keep({ ...saved, entry: { ...saved.entry, lines } });
    setDone(false);
  }

  async function download() {
    if (!saved) return;
    setError("");
    try {
      await downloadForm(EMPTY_PERSON, saved.entry.lines, true, saved.entry.no);
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "신고서를 만들지 못했어요.");
    }
  }

  function back() {
    setSheet(null);
    setStep("pick");
  }


  const entry = saved?.entry ?? null;
  const lines = entry?.lines ?? [];
  const total = totalOf(lines);
  const frames = entry?.thumbs ?? [];
  const at = Math.min(shown, Math.max(0, frames.length - 1));
  const sheetLine = sheet?.kind === "line" ? (lines.find((l) => l.key === sheet.key) ?? null) : null;
  const stepAt = STEPS.indexOf(step);
  const open = (key: string) => setSheet({ kind: "line", key });

  return (
    <main className={`trash tz is-${step}`}>
      <input ref={input} type="file" accept={IMAGE_ACCEPT} multiple hidden onChange={(e) => void pick(Array.from(e.target.files ?? []))} />

      <header className="tz-top">
        {step === "see" ? (
          <button type="button" className="tz-back" onClick={back} aria-label="뒤로">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        ) : (
          <span className="tz-back is-ghost" />
        )}
        <ol className="tz-dots" aria-label={`${stepAt + 1}/${STEPS.length}단계`}>
          {STEPS.map((s, i) => (
            <li key={s} className={i < stepAt ? "is-done" : i === stepAt ? "is-now" : ""} />
          ))}
        </ol>
        {step === "see" && frames.length > 1 ? (
          <div className="tz-pages">
            {frames.map((_, i) => (
              <button type="button" key={i} className={i === at ? "on" : ""} onClick={() => setShown(i)} aria-label={`사진 ${i + 1}`}>
                {i + 1}
              </button>
            ))}
          </div>
        ) : (
          <span className="tz-back is-ghost" />
        )}
      </header>

      <section className="tz-stage">
        {step === "pick" && (
          <div className="tz-pick">
            <ShotButton onPick={() => input.current?.click()} />
            {entry && frames[0] && (
              <button type="button" className="tz-resume" onClick={() => setStep("see")} aria-label="지난 신고 이어 보기">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={frames[0]} alt="" />
                <b>{won(total.won)}</b>
              </button>
            )}
          </div>
        )}

        {step === "read" && preview && (
          <Fit src={preview}>
            <span className="tz-grid" aria-hidden="true" />
            <span className="tz-scan" aria-hidden="true" />
          </Fit>
        )}

        {step === "see" && entry && frames[at] && (
          <Fit key={at} src={frames[at]} focus={focusOf(lines.filter((l) => l.photo === at))}>
            {(rect) => {
              const mine = lines.filter((l) => l.photo === at && l.box);
              return mine.map((line) => (
                <MachineBox
                  key={line.key}
                  line={line}
                  no={lines.indexOf(line) + 1}
                  rect={rect}
                  open={readable(line, mine, rect)}
                  on={sheetLine?.key === line.key}
                  onPick={() => open(line.key)}
                />
              ));
            }}
          </Fit>
        )}
      </section>

      {step === "read" && <Reading phase={phase} />}

      {step === "see" && entry && (
        <footer className="tz-dock">
          <div className="tz-chips">
            {lines.map((line, i) => {
              const row = rowById(line.rowId);
              const fee = lineFee(line);
              return (
                <button
                  type="button"
                  key={line.key}
                  className={`tz-chip is-${toneOf(line)}`}
                  onClick={() => {
                    if (line.photo >= 0) setShown(line.photo);
                    open(line.key);
                  }}
                >
                  <b>{i + 1}</b>
                  {shortName(line, row)}
                  <i>{fee === null ? "?" : won(fee)}</i>
                </button>
              );
            })}
            <button type="button" className="tz-chip is-add" onClick={() => setSheet({ kind: "add" })} aria-label="품목 더하기">
              ＋
            </button>
          </div>
          <div className="tz-sum">
            <div className="tz-sum-won">
              <strong>{won(total.won)}</strong>
              <span>원</span>
              {total.open > 0 && <em aria-label={`확인할 줄 ${total.open}개`}>{total.open}</em>}
            </div>
            <button type="button" className={`tz-hwpx${done ? " is-done" : ""}`} onClick={() => void download()} aria-label={done ? "신고서 다시 받기" : "신고서 받기"}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {done ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />}
              </svg>
              hwpx
            </button>
          </div>
        </footer>
      )}

      {sheet && entry && (
        <>
          <button type="button" className="tz-veil is-tap" onClick={() => setSheet(null)} aria-label="닫기" />
          <div className="tz-sheet" role="dialog" aria-label={sheet.kind === "add" ? "품목 더하기" : "품목 고치기"}>
            <span className="tz-grip" aria-hidden="true" />
            {sheet.kind === "add" && (
              <Finder
                onPick={(row) => {
                  changeLines([...lines, { key: `h${Date.now().toString(36)}`, rowId: row.id, seen: row.name, qty: row.kind === "per" ? null : 1, sure: true, photo: -1, touched: true }]);
                  setSheet(null);
                }}
                onClose={() => setSheet(null)}
              />
            )}
            {sheetLine && (
              <>
                {sheetLine.box && sheetLine.photo >= 0 && frames[sheetLine.photo] && <BoxCrop src={frames[sheetLine.photo]} box={sheetLine.box} />}
                <LineCard
                  line={sheetLine}
                  no={lines.indexOf(sheetLine) + 1}
                  selected
                  scroll={false}
                  onPatch={(patch) => changeLines(patchLine(lines, sheetLine.key, patch))}
                  onDrop={() => {
                    changeLines(lines.filter((l) => l.key !== sheetLine.key));
                    setSheet(null);
                  }}
                />
                <button type="button" className="tz-sheet-ok" onClick={() => setSheet(null)}>
                  확인
                </button>
              </>
            )}
          </div>
        </>
      )}

      {error && (
        <p className="tz-toast" role="alert" onClick={() => setError("")}>
          {error}
        </p>
      )}
    </main>
  );
}

/** 사진을 무대 안에 자르지 않고 맞춘다. 레이어는 맞춘 사진 크기(px)를 받아 그 위에 얹는다. */
interface Rect {
  w: number;
  h: number;
}

/** 물건들 자리를 다 덮는 틀(0~1). 둘레를 조금 남긴다. 물건이 없으면 null. */
function focusOf(lines: BulkyLine[]): [number, number, number, number] | null {
  const boxes = lines.flatMap((l) => (l.box ? [l.box] : []));
  if (boxes.length === 0) return null;
  const x0 = Math.min(...boxes.map((b) => b[0]));
  const y0 = Math.min(...boxes.map((b) => b[1]));
  const x1 = Math.max(...boxes.map((b) => b[2]));
  const y1 = Math.max(...boxes.map((b) => b[3]));
  const px = Math.max(0.04, (x1 - x0) * 0.1);
  const py = Math.max(0.04, (y1 - y0) * 0.1);
  return [Math.max(0, x0 - px), Math.max(0, y0 - py), Math.min(1, x1 + px), Math.min(1, y1 + py)];
}

/** 당겨 보기의 천장. 사진 전체 맞춤의 이 배까지만. */
const MAX_ZOOM = 2.4;

/**
 * 사진을 무대 안에 맞춘다. `focus` 가 있으면 그 틀이 무대를 채우게 당겨 보이고(물건이 한쪽에 몰린 사진),
 * 빈 곳을 누르면 전체 ↔ 당김. 레이어는 사진 전체 크기(px)를 받아 그 위에 얹는다.
 */
function Fit({
  src,
  focus = null,
  children,
}: {
  src: string;
  focus?: [number, number, number, number] | null;
  children?: React.ReactNode | ((rect: Rect) => React.ReactNode);
}) {
  const host = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Rect>({ w: 0, h: 0 });
  const [natural, setNatural] = useState<Rect | null>(null);
  const [whole, setWhole] = useState(false);

  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const onLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
  }, []);

  let rect: Rect = { w: 0, h: 0 };
  let view: Rect = { w: 0, h: 0 };
  let shift = { x: 0, y: 0 };
  let zoomed = false;
  if (natural && box.w && box.h) {
    const fit = Math.min(box.w / natural.w, box.h / natural.h);
    let scale = fit;
    if (focus && !whole) {
      const want = Math.min(box.w / (natural.w * (focus[2] - focus[0])), box.h / (natural.h * (focus[3] - focus[1])));
      scale = Math.max(fit, Math.min(want, fit * MAX_ZOOM));
    }
    zoomed = scale > fit * 1.05;
    rect = { w: Math.round(natural.w * scale), h: Math.round(natural.h * scale) };
    view = { w: Math.min(box.w, rect.w), h: Math.min(box.h, rect.h) };
    if (zoomed && focus) {
      const cx = ((focus[0] + focus[2]) / 2) * rect.w;
      const cy = ((focus[1] + focus[3]) / 2) * rect.h;
      shift = {
        x: Math.round(Math.min(0, Math.max(view.w - rect.w, view.w / 2 - cx))),
        y: Math.round(Math.min(0, Math.max(view.h - rect.h, view.h / 2 - cy))),
      };
    }
  }
  const canZoom = Boolean(focus) && (zoomed || whole);

  return (
    <div ref={host} className="tz-fit">
      <div
        className={`tz-view${canZoom ? " can-zoom" : ""}`}
        style={rect.w ? { width: view.w, height: view.h } : { visibility: "hidden" }}
        onClick={canZoom ? () => setWhole((v) => !v) : undefined}
      >
        <div className="tz-photo" style={{ width: rect.w || undefined, height: rect.h || undefined, transform: `translate(${shift.x}px, ${shift.y}px)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" draggable={false} onLoad={onLoad} />
          {rect.w > 0 && (typeof children === "function" ? children(rect) : children)}
        </div>
        {canZoom && (
          <span className="tz-zoom-mark" aria-hidden="true">
            {whole ? "⤢" : "⤡"}
          </span>
        )}
      </div>
    </div>
  );
}

/** 읽은 글 판의 높이(px). 테두리 안쪽 아래에 이만큼 깐다. */
const READ_H = 74;

/**
 * 읽은 글 판을 펼칠 자리가 있나. 테두리가 넉넉하고, 판이 깔릴 아래 띠를 다른 테두리가 20% 넘게 덮지 않을 때.
 * 겹친 자리에서는 금액만 작게 둔다(누르면 판이 뜬다).
 */
function readable(line: BulkyLine, all: BulkyLine[], rect: Rect): boolean {
  const [x0, y0, x1, y1] = line.box!;
  const w = (x1 - x0) * rect.w;
  const h = (y1 - y0) * rect.h;
  if (w < 128 || h < READ_H + 26) return false;
  const strip = { l: x0 * rect.w, r: x1 * rect.w, t: y1 * rect.h - READ_H, b: y1 * rect.h };
  let covered = 0;
  for (const other of all) {
    if (other === line || !other.box) continue;
    const [a, b, c, d] = other.box;
    const ow = Math.min(strip.r, c * rect.w) - Math.max(strip.l, a * rect.w);
    const oh = Math.min(strip.b, d * rect.h) - Math.max(strip.t, b * rect.h);
    if (ow > 0 && oh > 0) covered += ow * oh;
  }
  return covered / ((strip.r - strip.l) * READ_H) < 0.2;
}

/**
 * 한 물건의 레이어. 테두리 색은 확신(`toneOf`), 위 번호표는 이름 · 확신,
 * 안쪽 아래 판에는 기계가 본 것: 크기 어림 · 근거 · 고른 규격 · 금액 셈. 테두리가 작으면 금액만.
 */
function MachineBox({ line, no, rect, open, on, onPick }: { line: BulkyLine; no: number; rect: Rect; open: boolean; on: boolean; onPick: () => void }) {
  const [x0, y0, x1, y1] = line.box!;
  const row = rowById(line.rowId);
  const tone = toneOf(line);
  const w = (x1 - x0) * rect.w;
  const h = (y1 - y0) * rect.h;
  // 작은 테두리가 큰 테두리 위에 오게(눌리게).
  const z = on ? 60 : 50 - Math.round((x1 - x0) * (y1 - y0) * 40);
  const size = sizeText(line);
  const by = line.size?.by && line.size.by !== "직접 잼" && line.size.by !== "기준물 없음" ? line.size.by : "";
  const spec = row && !unitText(row) ? row.spec : "";
  const fee = lineFee(line);
  return (
    <button
      type="button"
      className={`tz-box is-${tone}${on ? " on" : ""}`}
      style={{ left: x0 * rect.w, top: y0 * rect.h, width: w, height: h, zIndex: z }}
      onClick={(e) => {
        e.stopPropagation();
        onPick();
      }}
      aria-label={`${no}번 ${shortName(line, row)} ${feeMath(line, row)}`}
    >
      <span className="tz-tag">
        <b>{no}</b>
        {shortName(line, row)}
        {line.conf !== undefined && !line.touched && <i>{line.conf}%</i>}
      </span>
      {open ? (
        <span className="tz-read">
          {size && (
            <span>
              {size}
              {by ? ` · ${by} 대비` : ""}
            </span>
          )}
          {line.why && <span>{line.why}</span>}
          {spec && <span>▸ {spec}</span>}
          <span className="tz-read-fee">→ {feeMath(line, row)}</span>
        </span>
      ) : (
        <span className="tz-read is-mini">
          {line.why && w >= 110 ? <small>{line.why}</small> : null}
          {fee === null ? "?" : `${won(fee)}원`}
        </span>
      )}
    </button>
  );
}

const PHASES = ["사진 여는 중", "물건 · 크기 · 수수료 보는 중"];

function Reading({ phase }: { phase: number }) {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const t = setInterval(() => setSec(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="tz-busy" aria-live="polite">
      <ol>
        {PHASES.map((p, i) => (
          <li key={p} className={i < phase ? "is-done" : i === phase ? "is-now" : ""}>
            <span className="tz-busy-dot" />
            {p}
            {i === phase && i === PHASES.length - 1 && <small>{sec}초</small>}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** 사진 올리기 단추의 그림. 통통한 안락의자에 얼굴과 신고필증 딱지. 글은 없다. */
/**
 * 사진 단추. 흰 판 하나가 손(포인터)을 따라 살짝 기운다(입체). 기울기는 CSS 변수로만, 움직임 줄이기면 멈춘다.
 * 안에는 흑백 안락의자 하나(눈 깜빡 · 신고필증 딱지). 글은 없다.
 */
function ShotButton({ onPick }: { onPick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const tilt = (x: number, y: number) => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", `${(-y * 14).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${(x * 16).toFixed(2)}deg`);
    el.style.setProperty("--gx", `${50 + x * 40}%`);
    el.style.setProperty("--gy", `${50 + y * 40}%`);
  };
  return (
    <div className="tz-shot-wrap">
      <button
        ref={ref}
        type="button"
        className="tz-shot"
        onClick={onPick}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          tilt((e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5);
        }}
        onPointerLeave={() => tilt(0, 0)}
        aria-label="버릴 물건 사진 올리기"
      >
        <span className="tz-shot-face">
          <ChairMark />
        </span>
      </button>
      <span className="tz-shot-floor" aria-hidden="true" />
    </div>
  );
}

function ChairMark() {
  return (
    <svg viewBox="0 0 120 120" width="108" height="108" aria-hidden="true" className="tz-chair">
      {/* 갈색 가죽 안락의자 · 호두나무 다리(무대는 흑백 그대로) */}
      <defs>
        <linearGradient id="tz-leather" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8a5733" />
          <stop offset="1" stopColor="#5e3a20" />
        </linearGradient>
        <linearGradient id="tz-arm" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7a4c2b" />
          <stop offset="1" stopColor="#4f301a" />
        </linearGradient>
        <linearGradient id="tz-seat" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b98559" />
          <stop offset="1" stopColor="#94643e" />
        </linearGradient>
      </defs>
      <rect x="26" y="20" width="68" height="56" rx="22" fill="url(#tz-leather)" />
      <rect x="30" y="62" width="60" height="22" rx="10" fill="url(#tz-seat)" stroke="#4a2d18" strokeWidth="2" />
      <rect x="14" y="48" width="22" height="42" rx="11" fill="url(#tz-arm)" />
      <rect x="84" y="48" width="22" height="42" rx="11" fill="url(#tz-arm)" />
      <rect x="20" y="82" width="80" height="12" rx="6" fill="#4a2d18" />
      <rect x="28" y="92" width="7" height="12" rx="3" fill="#2e1b0e" />
      <rect x="85" y="92" width="7" height="12" rx="3" fill="#2e1b0e" />
      <rect x="32" y="24" width="30" height="6" rx="3" fill="#fff" opacity="0.22" />
      <rect x="18" y="52" width="6" height="16" rx="3" fill="#fff" opacity="0.14" />
      <g className="tz-eyes">
        <circle cx="49" cy="44" r="3.6" fill="#fff" />
        <circle cx="71" cy="44" r="3.6" fill="#fff" />
      </g>
      <path d="M55 51 q5 5 10 0" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <g className="tz-sticker">
        <path d="M95 49 L101 31" stroke="#111" strokeWidth="1.4" />
        <g transform="rotate(14 103 22)">
          <rect x="93" y="14" width="20" height="17" rx="3" fill="#fff" stroke="#111" strokeWidth="1.6" />
          <path d="M97 20 h12 M97 25 h8" stroke="#111" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}

