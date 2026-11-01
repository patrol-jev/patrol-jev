"use client";

import { useEffect, useMemo, useState } from "react";
import { HUMAN_CHOICES, laneLabel, type LaneOrUnknown } from "@/core/lanes";
import { monthPeriod, spotChecks, type SavedSpot } from "@/core/period";
import { loadPhotos } from "@/ui/photo-store";
import type { DayRecord } from "@/ui/usage";

/**
 * 지난 날짜 보기.
 *
 * 순찰은 날마다 한 번이다. 그래서 달력이 목록보다 낫다. 어느 날 기록이 없는지가 한눈에 보인다.
 * 칸마다 그날 자리 수를 적고, 누르면 그날 자리와 사진이 아래에 펼쳐진다.
 * 기록은 **이 컴퓨터에만** 쌓인다(글은 localStorage, 사진 작은 사본은 IndexedDB).
 */

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const SUNDAY = "#c0392b";

export function DayCalendar({
  days,
  picked,
  onPick,
}: {
  days: DayRecord[];
  picked: string | null;
  onPick: (date: string | null) => void;
}) {
  const now = isoDate(new Date());
  const latest = days.length > 0 ? days[days.length - 1].date : now;
  const [cursor, setCursor] = useState(() => (picked ?? latest).slice(0, 7));

  const saved = useMemo(() => new Map(days.map((day) => [day.date, day])), [days]);
  const cells = useMemo(() => monthCells(cursor), [cursor]);
  const inMonth = days.filter((day) => day.date.startsWith(cursor));
  const spotsInMonth = inMonth.reduce((sum, day) => sum + day.groups, 0);
  const [year, month] = cursor.split("-").map(Number);

  if (days.length === 0) {
    return (
      <p className="py-6 text-center text-[12px] text-[var(--muted)]">
        아직 기록이 없어요. 「결과 보고서」에서 사진을 넣으면 그날이 여기 남아요.
      </p>
    );
  }

  const arrow = { background: "var(--wash)", color: "var(--ink)" };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setCursor(shiftMonth(cursor, -1))} aria-label="지난 달" className="h-9 w-9 rounded-full text-[16px]" style={arrow}>
          ‹
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="tnum text-[15px] font-semibold">
            {year}년 {month}월
          </p>
          <p className="tnum text-[11px] text-[var(--muted)]">
            {inMonth.length > 0 ? `순찰 ${inMonth.length}일 · 자리 ${spotsInMonth}곳` : "이 달에는 기록이 없어요"}
          </p>
        </div>
        <button type="button" onClick={() => setCursor(shiftMonth(cursor, 1))} aria-label="다음 달" className="h-9 w-9 rounded-full text-[16px]" style={arrow}>
          ›
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((name, i) => (
          <span key={name} className="pb-1 text-center text-[10.5px]" style={{ color: i === 0 ? SUNDAY : "var(--muted)" }}>
            {name}
          </span>
        ))}

        {cells.map((date, position) => {
          if (!date) return <span key={`blank-${position}`} />;
          const record = saved.get(date);
          const chosen = picked === date;
          const isToday = date === now;
          const sunday = position % 7 === 0;
          return (
            <button
              key={date}
              type="button"
              disabled={!record}
              onClick={() => onPick(chosen ? null : date)}
              title={record ? `사진 ${record.photos}장 · 자리 ${record.groups}곳` : undefined}
              className="tnum flex h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[13px] transition-transform active:scale-95"
              style={{
                background: chosen ? "var(--ink)" : record ? "var(--wash)" : "transparent",
                color: chosen ? "var(--paper)" : record ? (sunday ? SUNDAY : "var(--ink)") : "var(--muted)",
                border: isToday && !chosen ? "1px solid var(--ink)" : "1px solid transparent",
                opacity: record || isToday ? 1 : 0.4,
                fontWeight: record ? 600 : 400,
              }}
            >
              {Number(date.slice(8, 10))}
              {record && (
                <span className="text-[9.5px] font-normal" style={{ color: chosen ? "var(--paper)" : "var(--muted)" }}>
                  {record.groups}곳
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 고른 날의 기록. 자리마다 구분 · 위치 · 한 일과 그날 실린 사진(전 → 후)을 보여 준다.
 * 사진은 그날 보관한 작은 사본이다. 자리 차례와 사진 차례가 같다(그날 저장할 때 같은 차례로 남긴다).
 */
/** 지난 날 자리에서 사람이 고칠 수 있는 칸. */
export interface SpotPatch {
  address: string;
  lane: LaneOrUnknown;
  work: string;
}

export function PastDay({
  record,
  onCopy,
  onDelete,
  live = false,
  onOpen,
  onSwap,
  onEdit,
}: {
  record: DayRecord;
  onCopy: () => void;
  onDelete: () => void;
  /** 이 날의 회차가 아직 화면에 열려 있다(오늘 돌린 것). 그러면 고치는 일은 분류 카드에서 하고, 여기서는 그리로 데려만 간다. */
  live?: boolean;
  /** 열려 있는 회차의 그 자리 분류 카드로. */
  onOpen?: (at: number) => void;
  /** 지난 날 자리의 전·후 사진을 맞바꾼다. */
  onSwap?: (at: number) => void;
  /** 지난 날 자리의 주소·갈래·말을 고친다. */
  onEdit?: (at: number, patch: SpotPatch) => void;
}) {
  // 지우기는 두 번 누른다. 창(confirm)을 띄우지 않고 단추 글자가 바뀐다. 잘못 눌러도 한 번으로는 안 지워진다.
  const [arming, setArming] = useState(false);
  /** 고치는 칸을 연 자리(record.spots 의 차례). */
  const [editing, setEditing] = useState<number | null>(null);
  /** 크게 보는 사진. 없으면 null. 아무 데나 누르면 닫힌다. */
  const [zoom, setZoom] = useState<string | null>(null);
  const [shots, setShots] = useState<{ date: string; urls: Array<{ before: string | null; after: string | null }> } | null>(null);

  useEffect(() => {
    let alive = true;
    const made: string[] = [];
    const url = (bytes: Uint8Array | null) => {
      if (!bytes) return null;
      const one = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/jpeg" }));
      made.push(one);
      return one;
    };
    void loadPhotos(record.date).then((stored) => {
      if (!alive) return;
      setShots({ date: record.date, urls: (stored?.items ?? []).map((item) => ({ before: url(item.before), after: url(item.after) })) });
    });
    return () => {
      alive = false;
      for (const one of made) URL.revokeObjectURL(one);
    };
  }, [record.date, record.savedAt]);

  const spots = (record.spots ?? []).filter((spot) => spot.lane !== "unknown" && spot.lane !== "none_of_these");
  const urls = shots?.date === record.date ? shots.urls : [];
  const [year, month, day] = record.date.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()];
  const quiet = { background: "var(--wash)", color: "var(--ink)" };

  return (
    <section className="space-y-3 rounded-2xl p-3.5" style={{ border: "1px solid var(--line)" }}>
      <header className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="tnum text-[15px] font-semibold">
            {month}월 {day}일 ({weekday})
          </p>
          <p className="tnum text-[11px] text-[var(--muted)]">
            {record.dong ? `${record.dong} · ` : ""}사진 {record.photos}장 · 자리 {record.groups}곳
            {record.undecided ? ` · 못 정한 자리 ${record.undecided}곳` : ""}
          </p>
        </div>
        <button type="button" onClick={onCopy} className="rounded-full px-3 py-1.5 text-[12px]" style={quiet}>
          글 복사
        </button>
        <button
          type="button"
          onClick={() => {
            if (!arming) {
              setArming(true);
              return;
            }
            setArming(false);
            onDelete();
          }}
          onBlur={() => setArming(false)}
          className="rounded-full px-3 py-1.5 text-[12px]"
          style={arming ? { background: "var(--ink)", color: "var(--paper)" } : { ...quiet, color: "var(--muted)" }}
          title="이 날의 글·자리 목록·사진 사본을 이 기기에서 지웁니다"
        >
          {arming ? "한 번 더 누르면 지워요" : "이 날 지우기"}
        </button>
      </header>

      {spots.length === 0 ? (
        <pre className="overflow-auto whitespace-pre-wrap rounded-xl p-3 text-[12px] leading-relaxed" style={quiet}>
          {record.report}
        </pre>
      ) : (
        <ol className="space-y-2">
          {spots.map((spot, i) => {
            const at = (record.spots ?? []).indexOf(spot);
            const shot = urls[at];
            // 보고서의 「확인할 곳」과 같은 검사. 걸린 자리는 연한 빨강 테두리와 까닭 한 줄.
            const checks = spotChecks(spot, record.date, monthPeriod(record.date.slice(0, 7)));
            return (
              <li
                key={`${spot.address}-${i}`}
                id={`past-${record.date}-${at}`}
                className="flex scroll-mt-4 gap-3 rounded-xl p-2.5"
                style={checks.length > 0 ? { background: "rgba(214, 69, 65, 0.05)", border: "1.5px solid rgba(214, 69, 65, 0.55)" } : { background: "var(--wash)", border: "1.5px solid transparent" }}
              >
                <span className="tnum w-5 shrink-0 pt-0.5 text-[11px] text-[var(--muted)]">{i + 1}</span>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-[12.5px]">
                    <span className="mr-1.5 rounded-full px-2 py-0.5 text-[10.5px]" style={{ background: "var(--paper)", border: "1px solid var(--line)" }}>
                      {laneLabel(spot.lane)}
                    </span>
                    <b>{spot.address || "주소 미기재"}</b>
                    {spot.work && <span className="text-[var(--muted)]"> · {spot.work}</span>}
                  </p>
                  {checks.length > 0 && <p className="text-[11px]" style={{ color: "#b03a32" }}>확인할 것 · {checks.join(", ")}</p>}
                  {/* 고치는 길. 열려 있는 회차면 분류 카드로 가고, 지난 날이면 여기서 바로 바꾼다. */}
                  {live
                    ? onOpen && (
                        <button type="button" onClick={() => onOpen(at)} className="rounded-full px-2.5 py-1 text-[11px]" style={{ background: "var(--paper)", border: "1px solid var(--line)" }}>
                          분류에서 고치기
                        </button>
                      )
                    : (onSwap || onEdit) && (
                        <div className="flex flex-wrap gap-1.5">
                          {onSwap && spot.pair && shot?.before && shot?.after && (
                            <button
                              type="button"
                              onClick={() => onSwap(at)}
                              className="rounded-full px-2.5 py-1 text-[11px]"
                              style={spot.doubts?.includes("swap") ? { background: "#b03a32", color: "#fff" } : { background: "var(--paper)", border: "1px solid var(--line)" }}
                            >
                              전·후 바꾸기
                            </button>
                          )}
                          {onEdit && (
                            <button type="button" onClick={() => setEditing(editing === at ? null : at)} className="rounded-full px-2.5 py-1 text-[11px]" style={{ background: "var(--paper)", border: "1px solid var(--line)" }}>
                              {editing === at ? "닫기" : "주소·갈래 고치기"}
                            </button>
                          )}
                        </div>
                      )}
                  {editing === at && onEdit && (
                    <SpotEdit
                      spot={spot}
                      onSave={(patch) => {
                        onEdit(at, patch);
                        setEditing(null);
                      }}
                    />
                  )}
                  {(shot?.before || shot?.after) && (
                    <div className="flex gap-1.5">
                      {[shot.before, shot.after].map((src, k) =>
                        src ? (
                          <figure key={k} className="w-[46%] max-w-[180px]">
                            <button type="button" onClick={() => setZoom(src)} aria-label="크게 보기" className="relative block w-full cursor-zoom-in overflow-hidden rounded-lg">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={src} alt="" className="aspect-[4/3] w-full object-cover" />
                              <span aria-hidden className="absolute bottom-1 right-1 rounded px-1 text-[10px] leading-tight" style={{ background: "rgba(0,0,0,0.55)", color: "#fff" }}>
                                ⤢
                              </span>
                            </button>
                            <figcaption className="pt-0.5 text-center text-[10px] text-[var(--muted)]">{spot.pair ? (k === 0 ? "정비 전" : "정비 후") : "현장 확인"}</figcaption>
                          </figure>
                        ) : null,
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {zoom && (
        <button type="button" onClick={() => setZoom(null)} className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.85)" }} aria-label="닫기">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom} alt="" className="max-h-full max-w-full rounded-lg object-contain" />
        </button>
      )}
    </section>
  );
}

/** 지난 날 자리 한 곳의 주소·갈래·말을 고치는 칸. 저장을 눌러야 기록이 바뀐다. */
function SpotEdit({ spot, onSave }: { spot: SavedSpot; onSave: (patch: SpotPatch) => void }) {
  const [address, setAddress] = useState(spot.address);
  const [lane, setLane] = useState<LaneOrUnknown>(spot.lane);
  const [work, setWork] = useState(spot.work);
  const box = { background: "var(--paper)", border: "1px solid var(--line)", color: "var(--ink)" };
  return (
    <form
      className="flex flex-wrap items-center gap-1.5 text-[12px]"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ address: address.trim(), lane, work: work.trim() });
      }}
    >
      <input value={address} onChange={(event) => setAddress(event.target.value)} placeholder="주소(도로명)" aria-label="주소" className="min-w-0 flex-1 rounded-md px-2 py-1" style={box} />
      <select value={lane} onChange={(event) => setLane(event.target.value as LaneOrUnknown)} aria-label="갈래" className="rounded-md px-2 py-1" style={box}>
        {HUMAN_CHOICES.filter((one) => one !== "unknown").map((one) => (
          <option key={one} value={one}>
            {laneLabel(one)}
          </option>
        ))}
      </select>
      <input value={work} onChange={(event) => setWork(event.target.value)} placeholder="한 일(비우면 갈래의 기본 말)" aria-label="한 일" className="w-full rounded-md px-2 py-1" style={box} />
      <button type="submit" className="rounded-md px-3 py-1 text-[12px]" style={{ background: "var(--ink)", color: "var(--paper)" }}>
        저장
      </button>
    </form>
  );
}

function isoDate(value: Date): string {
  const month = `${value.getMonth() + 1}`.padStart(2, "0");
  return `${value.getFullYear()}-${month}-${`${value.getDate()}`.padStart(2, "0")}`;
}

/** 그 달의 칸들. 1일이 무슨 요일인지에 따라 앞을 비운다. */
function monthCells(cursor: string): (string | null)[] {
  const [year, month] = cursor.split("-").map(Number);
  if (!year || !month) return [];

  const first = new Date(year, month - 1, 1);
  const lastDay = new Date(year, month, 0).getDate();

  const cells: (string | null)[] = Array.from({ length: first.getDay() }, () => null);
  for (let day = 1; day <= lastDay; day++) {
    cells.push(`${year}-${`${month}`.padStart(2, "0")}-${`${day}`.padStart(2, "0")}`);
  }
  return cells;
}

function shiftMonth(cursor: string, by: number): string {
  const [year, month] = cursor.split("-").map(Number);
  const moved = new Date(year, month - 1 + by, 1);
  return `${moved.getFullYear()}-${`${moved.getMonth() + 1}`.padStart(2, "0")}`;
}
