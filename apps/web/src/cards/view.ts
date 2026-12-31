/** Answers of `/api/cards/*` as the browser gets them. Amounts are micro-USDC in decimal strings. */
export interface CardRow { id: string; mode: 'live' | 'sandbox'; type: 'online' | 'standard'; status: string; last4: string | null; activationPending: boolean }
/** `open`: whether new cards of each kind can be issued on this site now. */
export interface CardList { cards: CardRow[]; open: Record<CardRow['mode'], boolean> }
export interface CardState extends CardRow { frozen: boolean; balance: string | null; walletMethod: 'link' | 'none' }
export interface CardTransaction { id: string; description: string | null; amount: string; status: string; declineReason: string | null; date: string | null }
export interface CardCode { code: string; kind: string; receivedAt: string }
export interface CardDetails { number: string | null; cvv: string | null; expiry: string | null; name: string | null; billingAddress: string | null; detailsUrl: string | null }
