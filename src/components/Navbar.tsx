"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Compass, Layers, Medal, Upload } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Find Races", icon: Compass },
  { href: "/lists", label: "Lists", icon: Layers },
  { href: "/gpx-lab", label: "GPX Lab", icon: Upload },
  { href: "/passport", label: "PR Passport", icon: Medal },
];

export function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center shadow-sm group-hover:bg-orange-700 transition-colors">
            <Activity className="w-5 h-5" />
          </div>
          <div className="leading-tight">
            <div className="font-extrabold tracking-tight text-slate-950 text-lg">
              Course<span className="text-orange-600">Check</span>
            </div>
            <div className="text-[11px] font-medium text-slate-500 hidden sm:block">
              Race Scouting & PR Hub
            </div>
          </div>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/"
                ? pathname === "/" || pathname.startsWith("/races/")
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${
                  isActive
                    ? "bg-orange-50 text-orange-700 ring-1 ring-orange-200"
                    : "text-slate-600 hover:text-slate-950 hover:bg-slate-100"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
