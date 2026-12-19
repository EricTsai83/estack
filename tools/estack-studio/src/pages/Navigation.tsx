import { useEffect, useState } from "react";
import {
  BookOpen,
  Boxes,
  CircleCheck,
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
  "fix-bugs-or-build-features": Factory,
  ship: Rocket,
  explain: BookOpen,
  "adversarial-review": MessagesSquare,
  "review-loop": MonitorCheck,
  council: Group,
  "setup-pr-template-and-ci": Hammer,
  "prove-it": CircleCheck,
  "file-pr": GitPullRequest,
  "babysit-pr": Workflow,
  "leaving-pr-comments": PenLine,
  "diagnose-locally": Search,
  prototype: Shapes,
  statechart: Workflow,
  "design-apis-and-types": Boxes,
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
