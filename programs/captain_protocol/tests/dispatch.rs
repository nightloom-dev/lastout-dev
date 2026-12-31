mod common;

use anchor_lang::{error::ErrorCode, solana_program::instruction::Instruction};
use common::{funded_wallet, new_chain, send};

#[test]
fn an_unknown_instruction_is_rejected() {
    let mut svm = new_chain();
    let wallet = funded_wallet(&mut svm);
    let unknown = Instruction::new_with_bytes(captain_protocol::ID, &[0xff; 8], vec![]);

    let failure =
        send(&mut svm, &wallet, &[unknown]).expect_err("the program has no such instruction");

    let code = format!("Custom({})", ErrorCode::InstructionFallbackNotFound as u32);
    assert!(
        format!("{:?}", failure.err).contains(&code),
        "{:?}",
        failure.err
    );
}
