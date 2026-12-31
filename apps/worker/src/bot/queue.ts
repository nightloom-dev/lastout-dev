import { GrammyError } from 'grammy';

const GAP_MS = 40; // 25 messages a second; Telegram allows about 30 for a bot
const MAX_TRIES = 4;

interface Job { chatId: bigint; urgent: boolean; tries: number; send: () => Promise<unknown> }

/**
 * Every message leaves through here. Alarms go before everything else, and among them groups go first: one message there reaches
 * many people. `onGone` is called for a chat that blocked the bot or does not exist any more.
 */
export function createQueue(onGone: (chatId: bigint) => Promise<unknown>) {
  const jobs: Job[] = [];
  let pausedUntil = 0;

  const rank = (j: Job) => (j.urgent ? 0 : 2) + (j.chatId < 0n ? 0 : 1);
  const add = (job: Job) => {
    const at = jobs.findIndex((other) => rank(other) > rank(job));
    jobs.splice(at < 0 ? jobs.length : at, 0, job);
  };

  const run = async (job: Job) => {
    try {
      await job.send();
    } catch (e) {
      const code = e instanceof GrammyError ? e.error_code : 0;
      if (code === 403 || (code === 400 && /chat not found/i.test((e as GrammyError).description))) return void await onGone(job.chatId).catch(() => {});
      const wait = e instanceof GrammyError ? e.parameters.retry_after : undefined;
      if (wait) pausedUntil = Math.max(pausedUntil, Date.now() + wait * 1000);
      // A limit does not count as a try: the message is fine, it is only early.
      if (wait) add(job);
      else if (code !== 400 && ++job.tries < MAX_TRIES) setTimeout(() => add(job), 500 * 2 ** job.tries);
      else console.error('bot: message dropped', code);
    }
  };
  const timer = setInterval(() => {
    if (Date.now() < pausedUntil) return;
    const job = jobs.shift();
    if (job) void run(job);
  }, GAP_MS);

  return {
    push: (chatId: bigint, urgent: boolean, send: () => Promise<unknown>) => add({ chatId, urgent, tries: 0, send }),
    stop: () => clearInterval(timer),
  };
}
