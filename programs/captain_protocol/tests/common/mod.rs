//! Shared setup of the program tests: a fresh in-process chain with the built program loaded.

use anchor_lang::{prelude::Pubkey, solana_program::instruction::Instruction};
use litesvm::{types::TransactionResult, LiteSVM};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_signer::Signer;
use solana_transaction::Transaction;

const PROGRAM_SO: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/captain_protocol.so");

pub fn new_chain() -> LiteSVM {
    let mut svm = LiteSVM::new();
    svm.add_program_from_file(captain_protocol::ID, PROGRAM_SO)
        .expect("build the program first: npm run build:program");
    svm
}

pub fn funded_wallet(svm: &mut LiteSVM) -> Keypair {
    let wallet = Keypair::new();
    svm.airdrop(&wallet.pubkey(), 10_000_000_000).expect("airdrop");
    wallet
}

pub fn send(svm: &mut LiteSVM, payer: &Keypair, instructions: &[Instruction]) -> TransactionResult {
    let payer_key: Pubkey = payer.pubkey();
    let message = Message::new(instructions, Some(&payer_key));
    svm.send_transaction(Transaction::new(&[payer], message, svm.latest_blockhash()))
}
