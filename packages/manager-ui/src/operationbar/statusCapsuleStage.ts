import type { StatusTone } from "../components/StatusTag";

export type CapsuleProgress = { title: string; status: string; progress: number; tone: StatusTone };

export function statusCapsuleStage(activity: CapsuleProgress | undefined) {
  if (!activity) return "compact";
  if (activity.tone === "info") return "active";
  if (activity.tone === "success" && activity.progress === 100) return "confirmed";
  return "status";
}
