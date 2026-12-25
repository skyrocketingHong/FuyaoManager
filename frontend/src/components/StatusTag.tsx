import type { ReactNode } from 'react';
import { StatusTag as LibraryStatusTag } from 'manager-ui/indicators';
import type { StatusKind } from 'manager-ui/indicators';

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
