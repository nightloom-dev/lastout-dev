import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

interface Message { chat: string; text: string; urls: string[] }

/** Stands in for the Bot API of Telegram: hands out what a user wrote and keeps what the bot sent. */
export async function fakeTelegram() {
  const messages: Message[] = [];
  const updates: { update_id: number }[] = [];
  let id = 0;
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const answer = (result: unknown) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, result }));
    switch (req.url?.split('/').at(-1)) {
      case 'getMe': return answer({ id: 1, is_bot: true, first_name: 'LastOut', username: 'lastout_e2e_bot' });
      case 'getUpdates': {
        const fresh = () => updates.filter((u) => u.update_id >= (body.offset ?? 0));
        for (let i = 0; i < 20 && !fresh().length && !req.destroyed; i++) await new Promise((r) => setTimeout(r, 100));
        return answer(fresh());
      }
      case 'sendMessage': {
        const buttons = (body.reply_markup?.inline_keyboard ?? []) as { url: string }[][];
        messages.push({ chat: String(body.chat_id), text: body.text, urls: buttons.flat().map((b) => b.url) });
        return answer({ message_id: ++id, date: 0, chat: { id: body.chat_id, type: 'private' }, text: body.text });
      }
      default: return answer(true);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    messages,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    write: (chat: number, text: string) => {
      const length = text.split(' ')[0]!.length;
      updates.push({ update_id: ++id, message: {
        message_id: id, date: 0, text, chat: { id: chat, type: 'private', first_name: 'P' }, from: { id: chat, is_bot: false, first_name: 'P' },
        entities: [{ type: 'bot_command', offset: 0, length }],
      } } as { update_id: number });
    },
    close: () => { server.close(); server.closeAllConnections(); },
  };
}
