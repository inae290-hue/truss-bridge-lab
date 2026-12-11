import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "구조대 브릿지랩 · 트러스 교량 가상 실험",
  description: "중학교 기술 건설기술 단원 — 트러스 교량을 설계하고, 처짐을 비교하고, 질문으로 생각을 다듬는 가상 실험실",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
