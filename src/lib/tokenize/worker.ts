/** The background half of `background.ts`: loads a vocabulary and counts with it. */
import { loadEncoder } from './encoder';
import type { CountReply, CountRequest } from './background';

const reply = (message: CountReply): void => postMessage(message);

addEventListener('message', (event: MessageEvent<CountRequest>) => {
  const { id, text, encoding } = event.data;
  void loadEncoder(encoding).then((encoder) => {
    if (!encoder) return reply({ id, state: 'unavailable' });
    // Said before the count, so its time limit does not include the download.
    reply({ id, state: 'counting' });
    reply({ id, state: 'done', tokens: encoder.count(text) });
  });
});
