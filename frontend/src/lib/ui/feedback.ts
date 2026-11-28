import { App } from 'antd';
import { useId, useLayoutEffect, useMemo } from 'react';

type FeedbackLevel = 'success' | 'info' | 'warning' | 'error';

type Feedback = {
	id?: string;
	type: FeedbackLevel;
	content: string;
	description?: string;
	persistent?: boolean;
};

// The robot platform feedback policy keeps short results in Message and gives
// errors and persistent notices a Notification with a stable operation key.
export function useFeedback() {
	const { message, notification } = App.useApp();
	const owner = useId();
	const feedback = useMemo(() => {
		const notices = new Map<string, { kind: 'message' | 'notification' }>();
		let serial = 0;
		let active = true;
		function open({ id, type, content, description, persistent }: Feedback) {
			if (!active) return;
			const key = id ? `${owner}:${id}` : `${owner}:${++serial}`;
			const kind = type === 'error' || persistent ? 'notification' : 'message';
			const previous = notices.get(key);
			const notice = { kind } as const;
			notices.set(key, notice);
			if (previous && previous.kind !== kind) {
				if (previous.kind === 'notification') notification.destroy(key);
				else message.destroy(key);
			}
			const onClose = () => {
				if (notices.get(key) === notice) notices.delete(key);
			};
			if (kind === 'notification') {
				notification.open({
					key,
					type,
					title: content,
					description,
					placement: 'bottomRight',
					duration: persistent ? 0 : 6,
					role: type === 'error' ? 'alert' : 'status',
					onClose
				});
				return;
			}
			void message.open({
				key,
				type,
				content: description ? `${content} · ${description}` : content,
				onClose
			});
		}

		return {
			api: {
				open,
				success: (content: string) => open({ type: 'success', content }),
				info: (content: string) => open({ type: 'info', content }),
				warning: (content: string) => open({ type: 'warning', content }),
				error: (content: string) => open({ type: 'error', content })
			},
			attach: () => {
				active = true;
				return () => {
					active = false;
					const closing = [...notices];
					notices.clear();
					// AntApp refreshes holder refs during a commit. Close notices
					// once those refs are available again.
					queueMicrotask(() => {
						for (const [key, { kind }] of closing) {
							if (notices.has(key)) continue;
							if (kind === 'notification') notification.destroy(key);
							else message.destroy(key);
						}
					});
				};
			}
		};
	}, [message, notification, owner]);
	useLayoutEffect(feedback.attach, [feedback]);
	return feedback.api;
}
