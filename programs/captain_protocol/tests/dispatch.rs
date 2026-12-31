mod common;

use anchor_lang::{error::ErrorCode, solana_program::instruction::Instruction};
use common::{assert_fails_with, funded_wallet, new_chain, send};

#[test]
fn an_unknown_instruction_is_rejected() {
    let mut svm = new_chain();
    let wallet = funded_wallet(&mut svm);
    let unknown = Instruction::new_with_bytes(captain_protocol::ID, &[0xff; 8], vec![]);

    let result = send(&mut svm, &wallet, &[unknown]);

    assert_fails_with(result, ErrorCode::InstructionFallbackNotFound.into());
}
