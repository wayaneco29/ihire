import type { ReactNode } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/layout/BrandMark";

export function AuthPageFrame({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-4 py-6 sm:px-6 sm:py-10">
      <section className="w-full max-w-lg overflow-hidden rounded-lg border border-line border-t-4 border-t-brand-crimson bg-panel">
        <div className="border-b border-line px-6 py-6 sm:px-10">
          <BrandMark />
        </div>
        <div className="px-6 py-8 sm:px-10">{children}</div>
        <div className="border-t border-line px-6 py-3 text-center sm:px-10">
          <Link
            className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            href="/workflow"
          >
            View the applicant workflow
          </Link>
        </div>
      </section>
    </main>
  );
}
