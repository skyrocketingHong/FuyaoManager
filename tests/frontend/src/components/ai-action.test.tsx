// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import AiAction from '../../../../frontend/src/components/AiAction';
import { ApiError } from '../../../../frontend/src/lib/api/client';
import { i18nSnapshot, setLocale } from '../../../../frontend/src/lib/i18n/index';

afterEach(cleanup);

it('shows the localized provider error when the API supplies an English detail', async () => {
	const previous = i18nSnapshot().locale;
	setLocale('zh-CN');
	try {
		render(<AiAction label="生成摘要" run={async () => {
			throw new ApiError(502, 'ai_response_invalid', 'Invalid upstream response.', null);
		}} />);
		fireEvent.click(screen.getByRole('button', { name: '生成摘要' }));
		expect(await screen.findByText('模型服务返回的响应格式异常。请检查 API 格式和 Base URL。')).toBeTruthy();
	} finally {
		setLocale(previous);
	}
});
