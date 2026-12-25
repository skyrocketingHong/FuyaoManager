// 反馈记录与桥的形状同驱动 SDK 的 DeviceFeedback、DevicePageBridge 一致。界面库只按结构
// 接受宿主提供的桥，不依赖驱动 SDK 的类型。
export type FeedbackRecord = {
  id: string;
  level: "success" | "info" | "warning" | "error";
  message: string;
  description?: string;
  persistent?: boolean;
};
export type FeedbackBridge = {
  notify?: (feedback: FeedbackRecord) => boolean;
  dismissFeedback?: (id: string) => void;
};

// 短暂的成功和普通信息用消息，持续状态、警告和错误用通知。
export function feedbackPresentation(
  notice: Pick<FeedbackRecord, "level" | "persistent">,
): "message" | "notification" {
  return !notice.persistent && (notice.level === "success" || notice.level === "info")
    ? "message"
    : "notification";
}
