import { useEffect, useState } from "react";
import {
  BookOpen,
  Boxes,
  CircleCheck,
  Compass,
  Factory,
  FileCode2,
  FileText,
  GitPullRequest,
  Group,
  Hammer,
  Layers,
  MessagesSquare,
  MonitorCheck,
  PenLine,
  Rocket,
  Search,
  Shapes,
  Workflow,
  type LucideIcon,
} from "lucide-react";

const symbols: Record<string, LucideIcon> = {
  "factory": Factory,
  ship: Rocket,
  "estack-guide": Compass,
  explain: BookOpen,
  "interrogate": MessagesSquare,
  "review-loop": MonitorCheck,
  council: Group,
  "setup-pr": Hammer,
  "prove-it": CircleCheck,
  "file-pr": GitPullRequest,
  "babysit-pr": Workflow,
  "leaving-pr-comments": PenLine,
  "diagnose-locally": Search,
  prototype: Shapes,
  statechart: Workflow,
  "architect": Boxes,
  recap: FileText,
  "to-html": FileCode2,
  "write-skill": PenLine,
};
export function SkillIcon({ name, size = 16 }: { name: string; size?: number }) {
  const Icon = symbols[name] ?? Layers;
  return <Icon size={size} />;
}

export function ReadingProgress() {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const update = () => setProgress(window.scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight));
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    window.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", update);
    };
  }, []);
  return <div className="progress" style={{ transform: "scaleX(" + progress + ")" }} />;
}
