import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  axes: ["opsz", "SOFT"],
});

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Educational Insights — Income & Math Outcomes",
  description:
    "Exploring the correlation between household income and grade-8 math proficiency across US schools.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`}>
      <body>
        <Providers>
          <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/85 backdrop-blur-md">
            <div className="mx-auto max-w-7xl px-5 sm:px-8 h-14 flex items-center justify-between gap-4">
              <a href="/" className="flex items-center gap-2.5">
                <span
                  aria-hidden
                  className="grid place-items-center w-7 h-7 rounded-lg bg-[var(--text)] text-[var(--bg)] font-display text-sm font-semibold"
                >
                  Ei
                </span>
                <span className="font-display text-lg font-semibold tracking-tight">
                  Educational Insights
                </span>
              </a>
              <span className="hidden sm:block text-xs text-[var(--muted)] tracking-wide">
                US Grade-8 Math · Household Income · 2020–21
              </span>
            </div>
          </header>
          <main className="min-h-screen">{children}</main>
          <footer className="mt-24 border-t border-[var(--border)]">
            <div className="mx-auto max-w-7xl px-5 sm:px-8 py-10 grid gap-6 sm:grid-cols-3 text-sm text-[var(--muted)]">
              <div>
                <div className="font-display text-base text-[var(--text)] mb-1">Educational Insights</div>
                An experimental look at wealth and math outcomes. Directional only.
              </div>
              <div>
                <div className="font-semibold text-[var(--text)] text-xs uppercase tracking-wider mb-1">Data</div>
                Urban Institute EdFacts + US Census ACS.
              </div>
              <div>
                <div className="font-semibold text-[var(--text)] text-xs uppercase tracking-wider mb-1">Method</div>
                Income proxy: % households earning $150k+ in school ZIP. Math: grade-8 proficiency
                midpoint. Pearson r per county/state (min 3 schools).
              </div>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
