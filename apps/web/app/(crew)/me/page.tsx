import { NamePanel } from '../../../src/account/name-panel';
import { MeScreen } from '../../../src/ledger/me-screen';
import { TelegramPanel } from '../../../src/telegram/panel';

export const metadata = { title: 'My earnings' };

export default function MePage() {
  return <MeScreen><TelegramPanel /><NamePanel /></MeScreen>;
}
