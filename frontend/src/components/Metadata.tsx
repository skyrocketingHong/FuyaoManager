export { InlineMeta } from 'fuyao-web-ui/indicators';
export type { InlineMetaProps } from 'fuyao-web-ui/indicators';
export { MetaStack } from 'fuyao-web-ui/indicators';
export type { MetaStackProps } from 'fuyao-web-ui/indicators';
export { OptionLabel } from 'fuyao-web-ui/forms';
export type { OptionLabelProps } from 'fuyao-web-ui/forms';
export { OptionItem } from 'fuyao-web-ui/forms';
export type { OptionItemProps } from 'fuyao-web-ui/forms';
import { DialogTitle as LibraryDialogTitle } from 'fuyao-web-ui/forms';
import type { DialogTitleProps } from 'fuyao-web-ui/forms';
export type { DialogTitleProps };
export function DialogTitle(props: DialogTitleProps) {
	return <LibraryDialogTitle {...props} inlineSpace />;
}
