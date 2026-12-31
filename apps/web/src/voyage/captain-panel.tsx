'use client';

import type { VoyagePhase, VoyageView } from '@lastout/core';
import { addStake, soundHorn, withdraw, type VoyageRef } from '@lastout/core/program';
import { useWallet } from '@solana/wallet-adapter-react';
import type { TransactionInstruction } from '@solana/web3.js';
import { useEffect, useState } from 'react';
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

/** The buttons of the captain: topping up and the horn while the lock is active, withdrawing after the head start. */
export function CaptainPanel({ voyage, phase, mint, holdings, changed }: Props) {
  const { signTransaction } = useWallet();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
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

  return (
    <div className="flex flex-col items-start gap-3">
      {phase === 'active' && (
        <>
          <label className="flex flex-col gap-1 text-sm">
            Tokens to add to the lock
            <input
              className="rounded-box border border-line bg-page px-3 py-2 text-base" inputMode="decimal"
              value={amount} onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <Button disabled={off || stake === null} onClick={() => run((ref) => addStake(ref, stake!))}>Top up</Button>
          <Button disabled={off} onClick={() => run(soundHorn)}>Sound horn</Button>
          <p className="text-sm text-muted">The horn cannot be taken back: boarding closes and the head start begins.</p>
        </>
      )}
      {phase === 'horn' && <p>The crew has its head start. You can withdraw when it is over.</p>}
      {phase === 'unlocked' && <Button disabled={off || !canWithdraw} onClick={() => run(withdraw)}>Withdraw</Button>}
      {phase === 'closed' && <p>The lock is closed.</p>}
      {busy && <p role="status">Waiting for the wallet and the chain…</p>}
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  );
}
