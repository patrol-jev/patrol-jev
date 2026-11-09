import type { Metadata, Viewport } from "next";
import TrashApp from "./trash-app";
import "./trash.css";
import "./trash-flow.css";

/**
 * 대형폐기물 신고 · 주민 화면. 사진 → 수수료 표의 줄 → 신고서(.hwpx). 브라우저에서 바로 받고 서버에는 아무것도 남지 않는다.
 * 판단 · 셈 · 양식의 자리는 `src/core/bulky/` 와 `src/core/hwpx/bulky-form.ts`. 설명은 `docs/trash.md`.
 */
export const metadata: Metadata = {
  title: "대형폐기물 신고서",
  description: "버릴 물건을 찍으면 품목 · 규격 · 수수료를 골라 신고서 양식에 채워 드려요.",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
};

export default function Page() {
  return <TrashApp />;
}
