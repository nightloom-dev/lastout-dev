'use client';

import type { VoyagePhase, VoyageView } from '@lastout/core';
import { addStake, soundHorn, withdraw, type VoyageRef } from '@lastout/core/program';
import { useWallet } from '@solana/wallet-adapter-react';
import type { TransactionInstruction } from '@solana/web3.js';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Confirm } from '../shared/dazzle/ui/Pier';
import { Button, ErrorText } from '../shared/ui';
import { sendCaptain, stakeUnits, voyageRef, whenWithdrawWorks } from './captain';
import type { Holdings, Mint } from './chain';

interface Props {
  voyage: VoyageView;
  phase: VoyagePhase;
  mint: Mint;
  holdings?: Holdings;
  changed: () => void;
}

const HORN_NOTE = 'The horn cannot be taken back: boarding closes and the head start begins.';

/** The buttons of the captain: the horn, asked about twice, and topping up while the lock is active, withdrawing after the head start. */
export function CaptainPanel({ voyage, phase, mint, holdings, changed }: Props) {
  const { signTransaction } = useWallet();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const horn = useRef<HTMLButtonElement>(null);
  const [canWithdraw, setCanWithdraw] = useState(false);
  const stake = holdings ? stakeUnits(amount, mint, holdings.captain) : null;
  const { pda, captain, mint: address, voyageId } = voyage;
  const { program } = mint;

  useEffect(() => {
    if (phase !== 'unlocked') return;
    let stop: (() => void) | undefined;
    try {
      stop = whenWithdrawWorks(voyageRef(voyage, mint), () => setCanWithdraw(true));
    } catch (e) {
      setError((e as Error).message);
    }
    return () => {
      stop?.();
      setCanWithdraw(false);
    };
    // The voyage and the mint are new objects on every reading; only these fields name the transaction.
  }, [phase, pda, captain, address, voyageId, program]);

  const run = (instruction: (ref: VoyageRef) => TransactionInstruction) => {
    setError('');
    setBusy(true);
    Promise.resolve()
      .then(() => {
        const ref = voyageRef(voyage, mint);
        return sendCaptain(instruction(ref), ref.captain, signTransaction!);
      })
      .then(() => setAmount(''))
      .catch((e: Error) => setError(e.message || 'The transaction was not sent.'))
      .finally(() => {
        setBusy(false);
        changed();
      });
  };
  const off = busy || !signTransaction;
  // One transaction at a time: a question left open would sound the horn beside a top-up, or come back by itself after it.
  if (asking && off) setAsking(false);
  // The button is shown again first: a hidden one cannot take the focus back.
  const notYet = () => {
    flushSync(() => setAsking(false));
    horn.current?.focus({ preventScroll: true });
  };

  return (
    <div>
      {phase === 'active' && (
        <>
          <button type="button" ref={horn} className="slab go calm-go" hidden={asking} disabled={off} onClick={() => setAsking(true)}>Sound horn</button>
          {asking ? (
            <div className="adding">
              <Confirm danger yes="Sound the horn" onYes={() => run(soundHorn)} onNo={notYet}>
                {HORN_NOTE}
              </Confirm>
            </div>
          ) : <p className="aside-note">{HORN_NOTE}</p>}
          <div className="more-lock">
            <label>
              <span className="small">Tokens to add to the lock</span>
              <input className="field" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </label>
            <Button className="pale" disabled={off || stake === null} onClick={() => run((ref) => addStake(ref, stake!))}>Top up</Button>
          </div>
        </>
      )}
      {phase === 'horn' && <p className="calm-go">The crew has its head start. You can withdraw when it is over.</p>}
      {phase === 'unlocked' && <Button className="go calm-go" disabled={off || !canWithdraw} onClick={() => run(withdraw)}>Withdraw</Button>}
      {phase === 'closed' && <p className="calm-go">The lock is closed.</p>}
      {busy && <p role="status" className="small adding">Waiting for the wallet and the chain…</p>}
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  );
}
