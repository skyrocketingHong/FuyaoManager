import type { ReactNode } from 'react';
import { StatusTag as LibraryStatusTag } from 'fuyao-web-ui/indicators';
import type { StatusKind } from 'fuyao-web-ui/indicators';

export type { StatusKind };

export default function StatusTag({
	kind,
	children,
	className = ''
}: {
	kind: StatusKind;
	children: ReactNode;
	className?: string;
}) {
	return <LibraryStatusTag kind={kind} className={className}>{children}</LibraryStatusTag>;
}
