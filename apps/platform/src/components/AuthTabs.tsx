import Link from "next/link";
import { cn } from "@/lib/cn";

/** "Log in | Sign up" above a form, in the look of `SegmentedControl`. Each tab is a page. */
export function AuthTabs({
  active,
  login,
  signup,
}: {
  active: "login" | "signup";
  login: string;
  signup: string;
}) {
  const tabs = [
    { key: "login", href: login, label: "Log in" },
    { key: "signup", href: signup, label: "Sign up" },
  ];
  return (
    <nav
      aria-label="Log in or sign up"
      className="mt-5 grid grid-cols-2 rounded-[10px] border border-line/12 bg-bg p-1"
    >
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === active ? "page" : undefined}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center rounded-[7px] px-3 text-[14px] font-medium whitespace-nowrap",
            "transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
            tab.key === active
              ? "bg-card text-ink shadow-[0_1px_3px_rgb(26_26_26/0.09)]"
              : "text-muted hover:text-ink",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
