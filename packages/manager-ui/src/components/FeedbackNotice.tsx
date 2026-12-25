import { previewText } from "./textFit";
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { App } from "antd";
import {
  feedbackPresentation,
  type FeedbackBridge,
  type FeedbackRecord,
} from "./feedbackPolicy";

export { feedbackPresentation, type FeedbackBridge, type FeedbackRecord };

const BridgeContext = createContext<FeedbackBridge | undefined>(undefined);
export function DriverFeedbackProvider({
  bridge,
  children,
}: {
  bridge: FeedbackBridge;
  children: ReactNode;
}) {
  return <BridgeContext.Provider value={bridge}>{children}</BridgeContext.Provider>;
}

export function useFeedback(bridge?: FeedbackBridge) {
  const inherited = useContext(BridgeContext),
    { notification, message } = App.useApp();
  const target = bridge ?? inherited;
  return useMemo(
    () => ({
      open: (notice: FeedbackRecord) => {
        notice = {
          ...notice,
          message: previewText(notice.message, 512),
          ...(notice.description ? { description: previewText(notice.description, 1024) } : {}),
        };
        if (target?.notify?.(notice)) return;
        if (feedbackPresentation(notice) === "message") {
          notification.destroy(notice.id);
          void message.open({
            key: notice.id,
            type: notice.level,
            content: notice.description ? (
              <span>
                <strong>{notice.message}</strong>：{notice.description}
              </span>
            ) : (
              notice.message
            ),
          });
          return;
        }
        message.destroy(notice.id);
        notification[notice.level]({
          key: notice.id,
          title: notice.message,
          description: notice.description,
          placement: "bottomRight",
          duration: notice.persistent ? 0 : notice.level === "error" ? 6 : 4.5,
        });
      },
      close: (id: string) => {
        target?.dismissFeedback?.(id);
        notification.destroy(id);
        message.destroy(id);
      },
    }),
    [message, notification, target],
  );
}

// 同一来源只维护一个通知；轮询重复结果不叠加，恢复或卸载后移除。
export function FeedbackNotice({
  id,
  level = "info",
  message,
  description,
  persistent = false,
  bridge,
}: {
  id: string;
  level?: FeedbackRecord["level"];
  message?: string;
  description?: string;
  persistent?: boolean;
  bridge?: FeedbackBridge;
}) {
  const feedback = useFeedback(bridge);
  useEffect(() => {
    if (!message) return;
    feedback.open({ id, level, message, ...(description ? { description } : {}), persistent });
    return () => feedback.close(id);
  }, [feedback, id, level, message, description, persistent]);
  return null;
}
