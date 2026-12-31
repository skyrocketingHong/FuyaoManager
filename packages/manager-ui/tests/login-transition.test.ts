import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { createLoginTransition } from '../src/motion/loginTransition';

it('lets a fast sign-in commit with the sanitized frame and ignores a superseded capture', async () => {
  const first = Promise.withResolvers<HTMLCanvasElement | null>();
  const second = Promise.withResolvers<HTMLCanvasElement | null>();
  const captureViewportSnapshot = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const play = vi.fn<Parameters<typeof createLoginTransition>[0]['play']>(() => () => {});
  const { useLoginTransition } = createLoginTransition({ captureViewportSnapshot, play }, 'main', '#shell');
  const { result, rerender } = renderHook((screen) => useLoginTransition(screen, screen === 'login'),
    { initialProps: 'login' });
  const button = document.createElement('button');
  document.createElement('main').append(button);
  const prepare = () => result.current.prepare({ button, pointer: null });
  const stale = prepare();
  const ready = prepare();
  first.resolve(document.createElement('canvas'));
  expect(await stale).toBeUndefined();
  const canvas = document.createElement('canvas');
  second.resolve(canvas);
  expect(await ready).toBeDefined();
  expect(play).not.toHaveBeenCalled();
  rerender('platform');
  expect(play).toHaveBeenCalledTimes(1);
  expect(play.mock.calls[0][1].contentCanvas).toBe(canvas);
});
