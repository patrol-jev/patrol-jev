"use client";

/* eslint-disable @next/next/no-img-element */

import { HUMAN_CHOICES, laneLabel, type LaneOrUnknown, type Thresholds } from "@/core/lanes";
import { useEffect, useState, type MouseEvent } from "react";
import { decideLane, decidingJudgment } from "@/core/group";
import type { Described, Group, Judged, PhotoRole } from "@/core/types";
import type { PreparedPhoto } from "./photo";
import { Thumb } from "./thumb";
import { ChoiceBar, Chip, Ms, NoulRow } from "./jev";

/**
 * 한 자리(묶음) 한 칸.
 *
 * 무지개빛은 Jev 가 낸 값에만 붙는다. 사람이 손대면 그 자리는 회색이 된다.
 * 무엇을 기계가 정했고 무엇을 사람이 정했는지 나중에 봐도 구분되게.
 */
export function GroupCard({
  group,
  order,
  photos,
  judged,
  described,
  thresholds,
  isFirst,
  onLane,
  onAddress,
  onWork,
  phrases,
  defaultWork,
  onMergeUp,
  onSplitAt,
  moving,
  onMoveStart,
  onMovePick,
  onMoveHere,
  onRemove,
  pick,
  onRole,
  flagged = false,
  swapHint = false,
}: {
  group: Group;
  order: number;
  photos: PreparedPhoto[];
  judged: Record<number, Judged>;
  described: Record<number, Described>;
  thresholds: Thresholds;
  isFirst: boolean;
  onLane: (lane: LaneOrUnknown) => void;
  onAddress: (address: string) => void;
  /** 이 자리에 대해 일지에 적을 말. 비우면 란의 기본 문구를 쓴다. */
  onWork: (work: string) => void;
  /** 지금까지 써 본 말들. 고를 수 있게 띄운다. */
  phrases: string[];
  /** 그 란의 기본 문구. 안 고쳤을 때 무엇이 적히는지 보여 준다. */
  defaultWork: string;
  onMergeUp: () => void;
  onSplitAt: (photoIndex: number) => void;
  /** 사진 옮기기 중인가. 어느 자리에서 어느 장을 골랐나. 아니면 null. */
  moving: { from: string; picked: number[] } | null;
  onMoveStart: () => void;
  onMovePick: (photoIndex: number) => void;
  onMoveHere: () => void;
  /** 이 자리를 목록에서 뺀다. 사진은 남되 어느 자리에도 안 들어가고, 일지에도 안 실린다. */
  onRemove: () => void;
  /** 지금 이 자리의 전 칸·후 칸에 실리는 장. 일지에 안 실리는 자리면 null. */
  pick: { before: number | null; after: number | null } | null;
  /** 한 장의 쓰임을 사람이 정한다. null 이면 정한 것을 지우고 판정에 맡긴다. */
  onRole: (photoIndex: number, role: PhotoRole | null) => void;
  /** 보고서의 「확인할 곳」에 든 자리. 연한 빨강 테두리로 짚는다. */
  flagged?: boolean;
  /** 전 칸·후 칸의 장을 Jev 가 둘 다 반대로 봤다. 한 번에 뒤집는 단추를 낸다. */
  swapHint?: boolean;
}) {
  const byIndex = new Map(Object.values(judged).map((j) => [j.index, j]));
  // 지우기는 두 번 누른다(지난 날짜 지우기와 같은 결). 창을 띄우지 않고 단추 글자가 바뀐다.
  const [arming, setArming] = useState(false);
  const movingFromHere = moving?.from === group.id;
  // 막대는 이 묶음의 갈래를 정한 그 한 장의 분포다. 평균이 아니라 실제로 정한 값이다.
  const deciding = decidingJudgment(group.photos, byIndex, thresholds);
  // 기계 혼자였으면 무엇으로 봤을지. 사람이 고쳐 둔 자리에서 그 값을 나란히 보인다.
  // 덮었다는 것을 숨기면 그 자리에 정말 다른 일이 생긴 날 사람이 알아채지 못한다.
  const machineLane = decideLane(group.photos, byIndex, thresholds);
  const probabilities = deciding?.laneProbabilities ?? null;
  const undecided = group.lane === "unknown";
  /** 전체보기로 띄운 사진. 없으면 null. */
  const [zoom, setZoom] = useState<string | null>(null);
  /** 연번이나 카드 빈 곳을 누르면 뜨는 판(옮기기 · 합치기 · 지우기). */
  const [sheet, setSheet] = useState(false);
  /** 전·후를 바꾼 직후 잠깐 뜨는 팝업. 바뀐 두 장을 보여 준다. */
  const [swapped, setSwapped] = useState<{ before: string; after: string } | null>(null);
  useEffect(() => {
    if (!swapped) return;
    const timer = setTimeout(() => setSwapped(null), 1800);
    return () => clearTimeout(timer);
  }, [swapped]);
  const movingToHere = moving !== null && !movingFromHere && moving.picked.length > 0;
  const urlOf = (index: number | null) => (index === null ? null : (photos.find((p) => p.index === index)?.url ?? null));
  const pairBefore = pick ? urlOf(pick.before) : null;
  const pairAfter = pick ? urlOf(pick.after) : null;
  /** 지금 전 칸의 장을 후로, 후 칸의 장을 전으로 사람이 정한다. 판정보다 먼저 간다. */
  const swap = () => {
    if (!pick || pick.before === null || pick.after === null) return;
    onRole(pick.after, "before");
    onRole(pick.before, "after");
    if (pairBefore && pairAfter) setSwapped({ before: pairAfter, after: pairBefore });
  };
  const closeSheet = () => {
    setSheet(false);
    setArming(false);
  };
  /** 카드 빈 곳을 눌렀을 때. 칸 · 단추 · 사진 위는 그것대로 둔다. */
  const onCardClick = (event: MouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest("button, input, select, textarea, a, label, summary, details, img, [role=dialog]")) return;
    if (movingToHere) onMoveHere();
    else if (moving === null) setSheet(true);
  };

  const ms = group.photos.reduce((sum, i) => sum + (judged[i]?.ms ?? 0), 0);
  const plate = group.photos.map((i) => judged[i]?.addressPlate).find((v) => v != null) ?? null;
  // 주소를 도로명 색인과 맞춰 본 결과. 고친 것도, 못 찾은 번호도 숨기지 않는다.
  const corrected = group.photos.map((i) => described[i]?.signRaw).find((v) => v) ?? null;
  const missingNumber = group.photos.some((i) => described[i]?.signExists === false);
  const sameLocation = judged[group.photos[0]]?.sameLocation ?? null;

  return (
    <article
      id={`spot-${group.id}`}
      onClick={onCardClick}
      className={`scroll-mt-4 rounded-xl p-3 ${undecided && !group.edited && !flagged && !moving ? "iri-edge" : ""} ${movingToHere ? "move-to" : ""}`}
      style={{
        background: flagged ? "rgba(214, 69, 65, 0.04)" : "var(--paper)",
        border: movingFromHere || movingToHere ? "2px solid var(--ink)" : flagged ? "1.5px solid rgba(214, 69, 65, 0.55)" : "1px solid var(--line)",
        cursor: movingToHere ? "pointer" : undefined,
      }}
    >
      <header className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => (movingToHere ? onMoveHere() : moving === null ? setSheet(true) : undefined)}
          className="tnum rounded-md px-2 py-1 text-[12px] font-semibold"
          style={{ background: "var(--wash)", border: "1px solid var(--line)", color: "var(--ink)" }}
          aria-label={`${order}번 자리 · 옮기기 · 합치기 · 지우기`}
        >
          {order}
          {group.time ? <span className="font-normal text-[var(--muted)]">{` · ${group.time}`}</span> : null}
          <span aria-hidden className="ml-1 text-[var(--muted)]">⋯</span>
        </button>

        <select
          value={group.lane}
          onChange={(event) => onLane(event.target.value as LaneOrUnknown)}
          className="rounded-md px-2 py-1 text-[12px]"
          style={{ background: "var(--wash)", border: "1px solid var(--line)", color: "var(--ink)" }}
        >
          {HUMAN_CHOICES.map((lane) => (
            <option key={lane} value={lane}>
              {laneLabel(lane)}
            </option>
          ))}
        </select>

        <span className="flex-1" />

        {group.learned && !group.edited && (
          <span
            className="rounded px-1.5 py-0.5 text-[10px]"
            style={{ background: "var(--wash)", color: "var(--muted)" }}
          >
            지난번 고친 대로
            {machineLane !== "unknown" &&
              machineLane !== group.lane &&
              ` · 기계는 ${laneLabel(machineLane)}`}
          </span>
        )}

        {group.gpsMeters !== undefined && !group.edited && (
          <span
            className="rounded px-1.5 py-0.5 text-[10px]"
            style={{ background: "var(--wash)", color: "var(--muted)" }}
            title="사진의 찍힌 자리에서 가장 가까운 건물 출입구입니다. 이 브라우저 안에서 맞췄습니다. 틀리면 고치세요."
          >
            위치 · {group.gpsMeters}m
          </span>
        )}
        {group.edited && (
          <span
            className="rounded px-1.5 py-0.5 text-[10px]"
            style={{ background: "var(--wash)", color: "var(--muted)" }}
          >
            사람이 고침
          </span>
        )}

        {/* 떨어진 자리끼리는 「위와 합치기」로 못 잇는다. 사진을 골라 다른 연번으로 보내는 길이 따로 있다. */}
        {moving === null && (
          <button
            onClick={onMoveStart}
            className="rounded-md px-2 py-1 text-[11px] text-[var(--muted)] hover:text-[var(--ink)]"
            style={{ border: "1px solid var(--line)" }}
          >
            사진 옮기기
          </button>
        )}
        {moving !== null && movingFromHere && (
          <span className="rounded-full px-2.5 py-1 text-[11px] font-semibold" style={{ background: "var(--ink)", color: "var(--paper)" }}>
            옮길 사진을 누르세요 · {moving.picked.length}장
          </span>
        )}
        {moving !== null && !movingFromHere && (
          <button
            onClick={onMoveHere}
            disabled={moving.picked.length === 0}
            className={`rounded-full px-3 py-1 text-[12px] font-semibold ${movingToHere ? "move-here" : ""}`}
            style={{ background: "var(--ink)", color: "var(--paper)", opacity: moving.picked.length === 0 ? 0.35 : 1 }}
          >
            {order}번 여기로
          </button>
        )}
        {!isFirst && moving === null && (
          <button
            onClick={onMergeUp}
            className="rounded-md px-2 py-1 text-[11px] text-[var(--muted)] hover:text-[var(--ink)]"
            style={{ border: "1px solid var(--line)" }}
          >
            위와 합치기
          </button>
        )}
        {moving === null && (
          <button
            type="button"
            onClick={() => {
              if (!arming) {
                setArming(true);
                return;
              }
              setArming(false);
              onRemove();
            }}
            onBlur={() => setArming(false)}
            className="rounded-md px-2 py-1 text-[11px]"
            style={arming ? { background: "var(--ink)", color: "var(--paper)" } : { border: "1px solid var(--line)", color: "var(--muted)" }}
            title="이 자리를 목록에서 뺍니다. 사진은 남지만 일지에는 안 실립니다. 연번은 하나씩 당겨집니다."
          >
            {arming ? "한 번 더 누르면 지웁니다" : "이 자리 지우기"}
          </button>
        )}
      </header>

      {/* 주소와 문구는 각각 한 줄을 통째로 쓴다. 좁은 화면에서 칸이 좁으면 글자가 잘려 못 고친다. */}
      <div className="mt-2 space-y-1.5">
        <input
          value={group.address}
          onChange={(event) => onAddress(event.target.value)}
          placeholder="주소 (주소판이 없으면 비워 두세요)"
          className="w-full rounded-md px-2 py-1.5 text-[12px]"
          style={{ background: "var(--wash)", border: "1px solid var(--line)", color: "var(--ink)" }}
        />

        <input
          list="patrol-works"
          value={group.work ?? ""}
          onChange={(event) => onWork(event.target.value)}
          placeholder={`일지에 적을 말 (비우면 「${defaultWork}」)`}
          className="w-full rounded-md px-2 py-1.5 text-[12px]"
          style={{ background: "var(--wash)", border: "1px solid var(--line)", color: "var(--ink)" }}
        />
        <datalist id="patrol-works">
          {[defaultWork, ...phrases.filter((one) => one !== defaultWork)].map((one) => (
            <option key={one} value={one} />
          ))}
        </datalist>
      </div>

      {/* 일지의 전 칸 · 후 칸에 실리는 두 장. 바꾸면 여기서 바로 자리가 바뀐다. */}
      {pairBefore && pairAfter && moving === null && (
        <div className="mt-2 rounded-lg p-2" style={{ background: swapHint ? "rgba(176, 58, 50, 0.06)" : "var(--wash)" }}>
          {swapHint && (
            <p className="mb-1.5 text-[11.5px] font-medium" style={{ color: "#b03a32" }}>
              전·후가 바뀌었을 수 있어요.
            </p>
          )}
          <div className="flex items-center gap-2">
            <PairShot key={`b-${pairBefore}`} url={pairBefore} label="전" onZoom={setZoom} />
            <button
              type="button"
              onClick={swap}
              className="flex shrink-0 flex-col items-center gap-0.5 rounded-full px-3 py-1.5 text-[11.5px] font-semibold"
              style={swapHint ? { background: "#b03a32", color: "#fff" } : { background: "var(--paper)", border: "1px solid var(--line)", color: "var(--ink)" }}
            >
              <span aria-hidden className="text-[15px] leading-none">
                ⇄
              </span>
              전·후 바꾸기
            </button>
            <PairShot key={`a-${pairAfter}`} url={pairAfter} label="후" onZoom={setZoom} />
          </div>
        </div>
      )}

      <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
        {photos.map((photo) => (
          <Thumb
            key={photo.index}
            photo={photo}
            onOpen={() => (movingFromHere ? onMovePick(photo.index) : movingToHere ? onMoveHere() : setZoom(photo.url))}
            picked={movingFromHere ? moving!.picked.includes(photo.index) : undefined}
            slot={pick?.before === photo.index ? "전" : pick?.after === photo.index ? "후" : undefined}
            nudge={movingFromHere && moving!.picked.length === 0}
          />
        ))}
      </div>

      {/* 전체보기. 섬네일로는 주소판 글자가 안 보인다. 아무 데나 누르면 닫힌다. */}
      {zoom && (
        <button
          type="button"
          onClick={() => setZoom(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.85)" }}
          aria-label="닫기"
        >
          <img src={zoom} alt="" className="max-h-full max-w-full rounded-lg object-contain" />
        </button>
      )}

      {/* 전·후를 바꾼 직후. 두 장이 서로 자리를 건너가는 것을 보여 주고 저절로 닫힌다. */}
      {swapped && (
        <button
          type="button"
          onClick={() => setSwapped(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{ background: "rgba(20, 16, 12, 0.45)" }}
          aria-label="닫기"
        >
          <span className="swap-pop flex flex-col items-center gap-3 rounded-2xl px-5 py-4 shadow-xl" style={{ background: "var(--paper)", color: "var(--ink)" }}>
            <span className="flex items-center gap-3">
              <SwapShot url={swapped.before} label="전" from="right" />
              <span aria-hidden className="text-[18px]">
                ⇄
              </span>
              <SwapShot url={swapped.after} label="후" from="left" />
            </span>
            <span className="text-[14px] font-semibold">{order}번 자리 전·후를 바꿨어요</span>
            <span className="text-[11.5px] text-[var(--muted)]">결과 보고서에도 이대로 실립니다</span>
          </span>
        </button>
      )}

      {/* 연번 · 카드 빈 곳을 누르면 뜨는 판. 무엇을 할 수 있는지 글로 묻는다. */}
      {sheet && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" onClick={(event) => {
            event.stopPropagation();
            closeSheet();
          }}
          style={{ background: "rgba(20, 16, 12, 0.4)" }}>
          <div
            role="dialog"
            aria-label={`${order}번 자리`}
            onClick={(event) => event.stopPropagation()}
            className="sheet-in w-full max-w-md rounded-t-2xl p-4 sm:rounded-2xl"
            style={{ background: "var(--paper)", color: "var(--ink)", paddingBottom: "calc(16px + env(safe-area-inset-bottom))" }}
          >
            <p className="text-[15px] font-semibold">
              {order}번 자리 · 사진 {group.photos.length}장
            </p>
            <p className="mt-0.5 text-[12px] text-[var(--muted)]">사진을 옮길까요, 이 자리를 지울까요?</p>
            <div className="mt-3 flex flex-col gap-2">
              <SheetButton
                main
                title="사진 옮기기"
                hint="이 자리 사진 몇 장을 다른 연번이나 새 자리로 보냅니다"
                onClick={() => {
                  closeSheet();
                  onMoveStart();
                }}
              />
              {!isFirst && (
                <SheetButton
                  title="위와 합치기"
                  hint={`${order - 1}번 자리와 한 자리로 합칩니다`}
                  onClick={() => {
                    closeSheet();
                    onMergeUp();
                  }}
                />
              )}
              {pairBefore && pairAfter && (
                <SheetButton
                  title="전·후 바꾸기"
                  hint="일지의 전 칸 · 후 칸 사진을 맞바꿉니다"
                  onClick={() => {
                    closeSheet();
                    swap();
                  }}
                />
              )}
              <SheetButton
                danger={arming}
                title={arming ? "한 번 더 누르면 지웁니다" : "이 자리 지우기"}
                hint="사진은 남지만 일지에는 안 실립니다. 연번은 하나씩 당겨집니다"
                onClick={() => {
                  if (!arming) {
                    setArming(true);
                    return;
                  }
                  closeSheet();
                  onRemove();
                }}
              />
              <button type="button" onClick={closeSheet} className="mt-1 rounded-xl py-2.5 text-[13px] text-[var(--muted)]">
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mt-3 space-y-2">
        {probabilities ? (
          <ChoiceBar
            probabilities={probabilities}
            decided={!undecided}
            chosen={group.lane === "unknown" ? null : group.lane}
            ms={ms}
          />
        ) : (
          <div className="h-2 w-full rounded-full waiting" />
        )}

        <NoulRow label="주소판인가" value={plate} threshold={thresholds.addressPlate} />
        <NoulRow label="앞과 같은 자리" value={sameLocation} threshold={thresholds.sameLocation} />

        {corrected && (
          <p className="text-[11px] text-[var(--muted)]">
            읽은 글자 <b className="text-[var(--ink)]">{corrected}</b> 를 우리 동 도로명으로 고쳤습니다.
          </p>
        )}
        {missingNumber && (
          <p className="text-[11px] text-[var(--muted)]">
            이 도로에 없는 건물번호입니다. 주소판을 다시 보고 고쳐 주세요.
          </p>
        )}
      </div>

      {undecided && !group.edited && (
        <p className="mt-2 text-[11px] text-[var(--muted)]">
          확률이 문턱 아래입니다. <b className="text-[var(--ink)]">사람이 정해 주세요</b>. 억지로
          정하지 않는 편이 낫다고 보아 비워 두었습니다.
        </p>
      )}

      <details className="mt-2">
        <summary className="cursor-pointer text-[11px] text-[var(--muted)]">
          장별 판정 {group.photos.length}
        </summary>
        <div className="mt-2 space-y-3">
          {group.photos.map((index, position) => (
            <PhotoRow
              key={index}
              photo={photos.find((p) => p.index === index)}
              described={described[index]}
              judged={judged[index]}
              thresholds={thresholds}
              canSplit={position > 0}
              onSplit={() => onSplitAt(index)}
              used={pick ? (pick.before === index ? "before" : pick.after === index ? "after" : "none") : null}
              role={group.roles?.[index] ?? null}
              onRole={(role) => onRole(index, role)}
              onZoom={setZoom}
            />
          ))}
        </div>
      </details>
    </article>
  );
}

/** 전 칸 · 후 칸 한 장. 바뀌면 key 가 바뀌어 새로 들어오는 움직임이 한 번 돈다. */
function PairShot({ url, label, onZoom }: { url: string; label: "전" | "후"; onZoom: (url: string) => void }) {
  return (
    <button type="button" onClick={() => onZoom(url)} className="pair-in relative min-w-0 flex-1" aria-label={`${label} 사진 크게 보기`}>
      <img src={url} alt="" className="aspect-[4/3] w-full rounded-md object-cover" />
      <span className="absolute left-1 top-1 rounded px-1.5 text-[11px] font-semibold leading-5" style={{ background: "var(--ink)", color: "var(--paper)" }}>
        {label}
      </span>
    </button>
  );
}

/** 바꾼 직후 팝업의 한 장. 반대편에서 건너온다. */
function SwapShot({ url, label, from }: { url: string; label: "전" | "후"; from: "left" | "right" }) {
  return (
    <span className={`relative block ${from === "right" ? "swap-from-right" : "swap-from-left"}`}>
      <img src={url} alt="" className="h-24 w-24 rounded-lg object-cover" />
      <span className="absolute left-1 top-1 rounded px-1.5 text-[11px] font-semibold leading-5" style={{ background: "var(--ink)", color: "var(--paper)" }}>
        {label}
      </span>
    </span>
  );
}

function SheetButton({ title, hint, onClick, main = false, danger = false }: { title: string; hint: string; onClick: () => void; main?: boolean; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl px-4 py-3 text-left"
      style={
        main || danger
          ? { background: danger ? "#b03a32" : "var(--ink)", color: "var(--paper)" }
          : { background: "var(--wash)", border: "1px solid var(--line)", color: "var(--ink)" }
      }
    >
      <span className="block text-[14px] font-semibold">{title}</span>
      <span className="mt-0.5 block text-[11.5px]" style={{ opacity: 0.75 }}>
        {hint}
      </span>
    </button>
  );
}

function PhotoRow({
  photo,
  described,
  judged,
  thresholds,
  canSplit,
  onSplit,
  used,
  role,
  onRole,
  onZoom,
}: {
  photo?: PreparedPhoto;
  described?: Described;
  judged?: Judged;
  thresholds: Thresholds;
  canSplit: boolean;
  onSplit: () => void;
  /** 지금 일지의 어느 칸에 실리나. 일지에 안 실리는 자리면 null. */
  used: "before" | "after" | "none" | null;
  /** 사람이 정해 둔 쓰임. 안 정했으면 null. */
  role: PhotoRole | null;
  onRole: (role: PhotoRole | null) => void;
  /** 섬네일을 누르면 크게 본다. 카드 위의 섬네일 줄과 같은 전체보기다. */
  onZoom: (url: string) => void;
}) {
  const ROLES: Array<{ role: PhotoRole; label: string }> = [
    { role: "before", label: "전" },
    { role: "after", label: "후" },
    { role: "skip", label: "빼기" },
  ];
  return (
    <div className="flex gap-3 rounded-lg p-2" style={{ background: "var(--wash)" }}>
      {photo && (
        <button type="button" onClick={() => onZoom(photo.url)} aria-label="크게 보기" className="relative h-16 w-16 shrink-0 cursor-zoom-in overflow-hidden rounded">
          <img src={photo.url} alt="" className="h-full w-full object-cover" />
          <span aria-hidden className="absolute bottom-0.5 right-0.5 rounded px-1 text-[9px] leading-tight" style={{ background: "rgba(0,0,0,0.55)", color: "#fff" }}>
            ⤢
          </span>
        </button>
      )}

      <div className="min-w-0 flex-1 space-y-1.5">
        {/* 생성 모델이 적은 것. 늘 회색이다. */}
        <div className="flex items-start gap-2">
          <span
            className="mt-px shrink-0 rounded px-1.5 text-[10px] leading-4"
            style={{ background: "var(--gen)", color: "var(--paper)" }}
          >
            사진→글
          </span>
          <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-[var(--muted)]">
            {described ? described.captionKo || described.caption || "적힌 것 없음" : "읽는 중…"}
          </p>
          {described && <Ms ms={described.ms} of="gen" />}
        </div>

        {described?.signText && (
          <p className="text-[11px]">
            <span className="text-[var(--muted)]">읽은 주소판: </span>
            <span className="tnum">{described.signText}</span>
          </p>
        )}

        {judged ? (
          <>
            <ChoiceBar
              probabilities={judged.laneProbabilities}
              decided={judged.lane !== "unknown"}
              chosen={judged.lane === "unknown" ? null : judged.lane}
              ms={judged.ms}
            />
            <div className="flex items-center gap-2">
              <Chip kind="Choice" />
              <span className="text-[11px] text-[var(--muted)]">청소 전/후</span>
              <span className="ml-auto tnum text-[11px]">
                {{ before: "전", after: "후", not_applicable: "해당 없음" }[judged.stage]}
              </span>
            </div>
            <NoulRow label="주소판인가" value={judged.addressPlate} threshold={thresholds.addressPlate} />
            <NoulRow
              label="앞과 같은 자리"
              value={judged.sameLocation}
              threshold={thresholds.sameLocation}
            />
          </>
        ) : (
          <div className="h-2 w-2/3 rounded-full waiting" />
        )}

        {used !== null && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-[var(--muted)]">일지 사진</span>
            <b>{{ before: "전 칸", after: "후 칸", none: "안 실림" }[used]}</b>
            <span className="text-[var(--muted)]">{role ? "· 직접 정함" : "· 자동"}</span>
            <span className="ml-auto flex items-center gap-1">
              {ROLES.map((one) => (
                <button
                  key={one.role}
                  type="button"
                  onClick={() => onRole(role === one.role ? null : one.role)}
                  className="rounded px-1.5 py-0.5"
                  style={{
                    border: "1px solid var(--line)",
                    background: role === one.role ? "var(--ink)" : "var(--paper)",
                    color: role === one.role ? "var(--paper)" : "var(--muted)",
                  }}
                >
                  {one.label}
                </button>
              ))}
            </span>
          </div>
        )}

        {canSplit && (
          <button
            onClick={onSplit}
            className="text-[11px] text-[var(--muted)] underline underline-offset-2 hover:text-[var(--ink)]"
          >
            여기서 나누기
          </button>
        )}
      </div>
    </div>
  );
}
