import type { ReactNode } from "react";
import { BrandMark } from "@/components/layout/BrandMark";

export function AuthPageFrame({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-4 py-6 sm:px-6 sm:py-10">
      <section className="w-full max-w-xl overflow-hidden rounded-lg border border-line border-t-4 border-t-brand-crimson bg-panel">
        <div className="border-b border-line px-6 py-6 sm:px-10">
          <BrandMark />
        </div>
        <div className="px-6 py-8 sm:px-10">{children}</div>
      </section>
    </main>
  );
}
