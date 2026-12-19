import { useEffect, useRef, type ReactNode } from "react";
import { ChevronDown, GitBranch } from "lucide-react";

export function Menu({
  label,
  trigger,
  children,
  kind,
  alert,
}: {
  label: string;
  trigger: ReactNode;
  children: ReactNode;
  kind: string;
  alert?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const close = (e: Event) => {
      if (el.open && !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
    };
  }, []);
  return (
    <details
      ref={ref}
      className={`menu ${kind}`}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.currentTarget.open = false;
          e.currentTarget.querySelector("summary")?.focus();
        }
      }}
    >
      <summary aria-label={label} title={label} className={alert ? "bad" : ""}>
        {trigger}
        <ChevronDown size={13} />
      </summary>
      <div
        className="dropdown"
        onClick={(e) => {
          if ((e.target as Element).closest("[data-dismiss]")) ref.current!.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
}

export function Branch({ name }: { name: string }) {
  return (
    <>
      <GitBranch size={15} />
      <span>{name}</span>
    </>
  );
}
