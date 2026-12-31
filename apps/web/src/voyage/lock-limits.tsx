/** What the lock does not protect from. It stands next to every lock we show. */
export function LockLimits() {
  return (
    <ul aria-label="What the lock does not guarantee" className="list-disc pl-5 text-sm text-muted">
      <li>The captain may have a second wallet holding the same token.</li>
      <li>The captain can sell any tokens they did not lock, at any time.</li>
      <li>The issuer of a stock can freeze or pause the token.</li>
      <li>While the program has an upgrade key, the team can replace the program.</li>
    </ul>
  );
}

export const STOCK_NOTICE = 'Tokenized stocks are not available to US residents and may not give shareholder rights.';
