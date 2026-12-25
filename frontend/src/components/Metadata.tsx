export { InlineMeta } from 'manager-ui/indicators';
export type { InlineMetaProps } from 'manager-ui/indicators';
export { MetaStack } from 'manager-ui/indicators';
export type { MetaStackProps } from 'manager-ui/indicators';
export { OptionLabel } from 'manager-ui/forms';
export type { OptionLabelProps } from 'manager-ui/forms';
export { OptionItem } from 'manager-ui/forms';
export type { OptionItemProps } from 'manager-ui/forms';
import { DialogTitle as LibraryDialogTitle } from 'manager-ui/forms';
import type { DialogTitleProps } from 'manager-ui/forms';
export type { DialogTitleProps };
export function DialogTitle(props: DialogTitleProps) {
	return <LibraryDialogTitle {...props} inlineSpace />;
}
