import { GrammyError, type Api } from 'grammy';

const GAP_MS = 40; // 25 messages a second; Telegram allows about 30 for a bot
const ANSWER_MS = 10_000; // grammY itself would wait for more than eight minutes
const MAX_BACKOFF_MS = 5_000;
const FLOODED_CHATS = 3;

/** grammY has its own type for the same thing. */
export type Signal = Parameters<Api['sendMessage']>[3];
type Send = (chatId: string, signal: AbortSignal) => Promise<unknown>;
interface Job { chatId: bigint; urgent: boolean; until: number; tries: number; send: Send }
interface Options {
  /** The chat blocked the bot or does not exist any more. */
  onGone: (chatId: bigint) => Promise<unknown>;
  /** A group became a supergroup and has a new id. */
  onMoved: (from: bigint, to: bigint) => Promise<unknown>;
}

/**
 * Every message leaves through here. Alarms go before everything else, and among them groups go first: one message there reaches
 * many people. A message is repeated until it is sent or `until` has passed.
 */
export function createQueue({ onGone, onMoved }: Options) {
  const jobs: Job[] = [];
  /** Chats refused for too many messages since the last message that went through. */
  const flooded = new Set<bigint>();
  let pausedUntil = 0;

  const rank = (j: Job) => (j.urgent ? 0 : 2) + (j.chatId < 0n ? 0 : 1);
  const add = (job: Job) => {
    const at = jobs.findIndex((other) => rank(other) > rank(job));
    jobs.splice(at < 0 ? jobs.length : at, 0, job);
  };
  const again = (job: Job, wait: number) => {
    if (Date.now() + wait < job.until) setTimeout(() => add(job), wait).unref();
    else console.error('bot: message dropped, it is too late for it');
  };

  const run = async (job: Job): Promise<void> => {
    try {
      await answered((signal) => job.send(String(job.chatId), signal));
      flooded.clear();
    } catch (e) {
      const { error_code: code, description, parameters } = e instanceof GrammyError ? e : { error_code: 0, description: '', parameters: {} };
      if (parameters.migrate_to_chat_id) {
        const from = job.chatId;
        job.chatId = BigInt(parameters.migrate_to_chat_id);
        await run(job);
        await onMoved(from, job.chatId).catch(() => {});
      } else if (code === 403 || (code === 400 && /chat not found/i.test(description))) await onGone(job.chatId).catch(() => {});
      else if (parameters.retry_after) {
        // Usually the limit of this one chat, and anybody can fill it. Only when several in a row are refused is it ours.
        const wait = parameters.retry_after * 1000;
        if (flooded.add(job.chatId).size >= FLOODED_CHATS) pausedUntil = Math.max(pausedUntil, Date.now() + wait);
        again(job, wait);
      } else if (code === 400) console.error('bot: message dropped', code);
      else again(job, Math.min(MAX_BACKOFF_MS, 500 * 2 ** job.tries++));
    }
  };
  const timer = setInterval(() => {
    if (Date.now() < pausedUntil) return;
    const job = jobs.shift();
    if (job) void run(job);
  }, GAP_MS);

  return {
    push: (chatId: bigint, urgent: boolean, send: Send, until = Date.now() + 60_000) => add({ chatId, urgent, until, tries: 0, send }),
    stop: () => clearInterval(timer),
  };
}

/** Gives the call up when it takes too long. The message may still arrive, and then it comes twice: better than never. */
async function answered(call: (signal: AbortSignal) => Promise<unknown>) {
  const abort = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => {
      abort.abort();
      reject(new Error('no answer'));
    }, ANSWER_MS);
  });
  try {
    await Promise.race([call(abort.signal), late]);
  } finally {
    clearTimeout(timer);
  }
}
