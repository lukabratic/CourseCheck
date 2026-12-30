import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { RunnerStoreProvider } from "@/components/RunnerStoreProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "CourseCheck — Running Race Finder, Elevation Scouting & Amateur PR Hub",
  description:
    "Find fast BQ & PR running races with real GPX elevation profiles, historical race-day weather, porta-potty & parking logistics, and structured amateur runner reviews.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-screen flex flex-col bg-[#fafaf8] text-slate-900"
      >
        <RunnerStoreProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <footer className="border-t border-slate-200 bg-white mt-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm text-slate-500">
            <div>
              <span className="font-bold text-slate-900">CourseCheck</span>{" "}
              <span className="text-slate-400">·</span> Pre-race scouting reports, GPX elevation intelligence, and amateur PR tracking.
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span>RunSignup Open API + Affiliate Ready</span>
              <span className="text-slate-300">|</span>
              <span>Open-Meteo Historical Weather</span>
              <span className="text-slate-300">|</span>
              <span>PostgreSQL + PostGIS</span>
            </div>
          </div>
          </footer>
        </RunnerStoreProvider>
      </body>
    </html>
  );
}
