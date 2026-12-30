import { act, render } from '@testing-library/react-native';

import IndexRedirect from '../index';

const mockRedirect = jest.fn((_props: { href: string }) => null);

jest.mock('expo-router', () => ({
  Redirect: (props: { href: string }) => mockRedirect(props),
}));

describe('mobile startup route', () => {
  let frames: (FrameRequestCallback | undefined)[] = [];
  const nextFrame = () => act(async () => frames.splice(0).forEach((callback) => callback?.(0)));

  beforeEach(() => {
    frames = [];
    mockRedirect.mockClear();
    jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => frames.push(callback));
    jest.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation((id) => {
      frames[Number(id) - 1] = undefined;
    });
  });
  afterEach(() => jest.restoreAllMocks());

  test('redirects the root route to Home, once the first drawing is on the screen', async () => {
    await render(<IndexRedirect />);
    await nextFrame();
    // Any sooner, and Android can blank the app at the next change of tab.
    expect(mockRedirect).not.toHaveBeenCalled();
    await nextFrame();
    expect(mockRedirect).toHaveBeenCalledWith(expect.objectContaining({ href: '/home' }));
  });

  test('does nothing if a link has opened another screen by then', async () => {
    const screen = await render(<IndexRedirect />);
    await nextFrame();
    await screen.unmount();
    await nextFrame();
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});
