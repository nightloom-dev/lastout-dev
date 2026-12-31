//! A voyage after it is opened: more stake, the horn and the way out.

mod common;

use anchor_lang::{
    error::ErrorCode as AnchorError, prelude::Pubkey, solana_program::instruction::Instruction,
    InstructionData, ToAccountMetas,
};
use anchor_spl::token_2022::spl_token_2022;
use captain_protocol::{
    mint::STOCK_MINTS, CaptainExited, ErrorCode, HornSounded, StakeAdded, Voyage,
};
use common::*;
use litesvm::types::TransactionResult;
use solana_keypair::Keypair;
use solana_signer::Signer;

/// The default terms: a headstart of 120 s and at most an hour.
const HEADSTART: i64 = 120;
const EXPIRY: i64 = NOW + 3_600;
const AUTO_HORN: i64 = EXPIRY - HEADSTART;

fn instruction(accounts: impl ToAccountMetas, data: impl InstructionData) -> Instruction {
    Instruction::new_with_bytes(
        captain_protocol::ID,
        &data.data(),
        accounts.to_account_metas(None),
    )
}

/// The instructions of `wallet` on the voyage of the dock's captain. For the captain they are the honest ones; for
/// anybody else they point at that voyage with the stranger's own signature and token account.
fn add_stake(dock: &Dock, wallet: &Pubkey, amount: u64) -> Instruction {
    instruction(
        captain_protocol::accounts::AddStake {
            captain: *wallet,
            mint: dock.mint,
            voyage: dock.voyage(),
            vault: dock.vault(),
            captain_token: token_address(wallet, &dock.mint, &dock.token_program),
            token_program: dock.token_program,
        },
        captain_protocol::instruction::AddStake { amount },
    )
}

fn sound_horn(dock: &Dock, wallet: &Pubkey) -> Instruction {
    instruction(
        captain_protocol::accounts::SoundHorn {
            captain: *wallet,
            voyage: dock.voyage(),
        },
        captain_protocol::instruction::SoundHorn {},
    )
}

fn withdraw(dock: &Dock, wallet: &Pubkey) -> Instruction {
    instruction(
        captain_protocol::accounts::Withdraw {
            captain: *wallet,
            mint: dock.mint,
            voyage: dock.voyage(),
            vault: dock.vault(),
            captain_token: token_address(wallet, &dock.mint, &dock.token_program),
            token_program: dock.token_program,
            associated_token_program: anchor_spl::associated_token::ID,
            system_program: anchor_lang::system_program::ID,
        },
        captain_protocol::instruction::Withdraw {},
    )
}

/// Sends as the captain, at the time `at`.
fn captain_does(
    dock: &mut Dock,
    at: i64,
    build: impl FnOnce(&Dock, &Pubkey) -> Instruction,
) -> TransactionResult {
    set_time(&mut dock.svm, at);
    // The same instruction is sent again at another time, so the transaction must not repeat.
    dock.svm.expire_blockhash();
    let instruction = build(dock, &dock.captain.pubkey());
    send(&mut dock.svm, &dock.captain, &[instruction])
}

fn opened(token_program: Pubkey) -> Dock {
    let mut dock = Dock::plain(token_program);
    dock.open(Terms::default()).expect("open the voyage");
    dock
}

fn state(dock: &Dock) -> Voyage {
    read_voyage(&dock.svm, &dock.voyage())
}

fn assert_left(dock: &Dock, at: i64) {
    assert_eq!(state(dock).closed_at, at);
    assert_eq!(balance(&dock.svm, &dock.captain_token), BALANCE);
    let vault = dock.svm.get_account(&dock.vault());
    assert!(
        vault.is_none_or(|account| account.lamports == 0),
        "the vault is closed"
    );
}

#[test]
fn a_captain_adds_stake_until_the_horn() {
    for token_program in TOKEN_PROGRAMS {
        let mut dock = opened(token_program);

        let added: StakeAdded = event(captain_does(&mut dock, AUTO_HORN - 1, |dock, captain| {
            add_stake(dock, captain, 500)
        }));

        assert_eq!(
            (added.voyage, added.amount, added.total_staked),
            (dock.voyage(), 500, 1_500)
        );
        assert_eq!(state(&dock).total_staked, 1_500);
        assert_eq!(state(&dock).initial_amount, 1_000);
        assert_eq!(balance(&dock.svm, &dock.vault()), 1_500);
        assert_eq!(balance(&dock.svm, &dock.captain_token), BALANCE - 1_500);
    }
}

#[test]
fn no_stake_is_added_after_the_horn() {
    let mut sounded = opened(anchor_spl::token::ID);
    captain_does(&mut sounded, NOW + 10, sound_horn).expect("sound the horn");
    let after_the_horn = captain_does(&mut sounded, NOW + 11, |dock, captain| {
        add_stake(dock, captain, 1)
    });
    assert_fails_with(after_the_horn, ErrorCode::HornAlreadySounded.into());

    let mut expiring = opened(anchor_spl::token::ID);
    let after_the_automatic_horn = captain_does(&mut expiring, AUTO_HORN, |dock, captain| {
        add_stake(dock, captain, 1)
    });
    assert_fails_with(
        after_the_automatic_horn,
        ErrorCode::HornAlreadySounded.into(),
    );
}

#[test]
fn an_empty_stake_is_rejected() {
    let mut dock = opened(anchor_spl::token::ID);

    let result = captain_does(&mut dock, NOW, |dock, captain| add_stake(dock, captain, 0));

    assert_fails_with(result, ErrorCode::InvalidAmount.into());
}

#[test]
fn the_horn_sets_when_the_position_unlocks() {
    let mut dock = opened(anchor_spl::token::ID);

    let horn: HornSounded = event(captain_does(&mut dock, AUTO_HORN - 10, sound_horn));

    assert_eq!(horn.voyage, dock.voyage());
    assert_eq!(
        (horn.horn_ts, horn.unlock_ts),
        (AUTO_HORN - 10, EXPIRY - 10)
    );
    assert_eq!(state(&dock).horn_ts, AUTO_HORN - 10);
    let early = captain_does(&mut dock, EXPIRY - 11, withdraw);
    assert_fails_with(early, ErrorCode::PassengersAboard.into());
    captain_does(&mut dock, EXPIRY - 10, withdraw).expect("withdraw");
}

#[test]
fn the_horn_sounds_only_once() {
    let mut dock = opened(anchor_spl::token::ID);
    captain_does(&mut dock, NOW + 10, sound_horn).expect("sound the horn");

    let again = captain_does(&mut dock, NOW + 20, sound_horn);

    assert_fails_with(again, ErrorCode::HornAlreadySounded.into());
    assert_eq!(state(&dock).horn_ts, NOW + 10);
}

#[test]
fn the_captain_cannot_sound_the_horn_after_the_automatic_one() {
    for at in [AUTO_HORN, AUTO_HORN + 1, EXPIRY] {
        let mut dock = opened(anchor_spl::token::ID);

        let result = captain_does(&mut dock, at, sound_horn);

        assert_fails_with(result, ErrorCode::HornAlreadySounded.into());
    }
}

#[test]
fn the_captain_cannot_leave_before_the_headstart_is_over() {
    for token_program in TOKEN_PROGRAMS {
        let mut dock = opened(token_program);
        let without_a_horn = captain_does(&mut dock, NOW + 1, withdraw);
        assert_fails_with(without_a_horn, ErrorCode::PassengersAboard.into());

        captain_does(&mut dock, NOW + 100, sound_horn).expect("sound the horn");
        let a_second_early = captain_does(&mut dock, NOW + 100 + HEADSTART - 1, withdraw);
        assert_fails_with(a_second_early, ErrorCode::PassengersAboard.into());
        assert_eq!(balance(&dock.svm, &dock.vault()), 1_000);

        let exit: CaptainExited = event(captain_does(&mut dock, NOW + 100 + HEADSTART, withdraw));

        assert_eq!(
            (exit.voyage, exit.amount, exit.closed_at),
            (dock.voyage(), 1_000, NOW + 100 + HEADSTART)
        );
        assert_left(&dock, NOW + 100 + HEADSTART);
    }
}

#[test]
fn the_captain_leaves_at_the_expiry_without_a_horn() {
    for token_program in TOKEN_PROGRAMS {
        let mut dock = opened(token_program);
        let a_second_early = captain_does(&mut dock, EXPIRY - 1, withdraw);
        assert_fails_with(a_second_early, ErrorCode::PassengersAboard.into());

        captain_does(&mut dock, EXPIRY, withdraw).expect("withdraw");

        assert_left(&dock, EXPIRY);
    }
}

#[test]
fn a_captain_leaves_only_once() {
    let mut dock = opened(anchor_spl::token::ID);
    captain_does(&mut dock, EXPIRY, withdraw).expect("withdraw");

    // The vault is gone, so the accounts no longer load.
    let again = captain_does(&mut dock, EXPIRY + 1, withdraw);
    assert_fails_with(again, AnchorError::AccountNotInitialized.into());

    // Anybody can create the vault again; the voyage itself still remembers the exit.
    let voyage = dock.voyage();
    token_account(
        &mut dock.svm,
        &dock.captain,
        &voyage,
        &dock.mint,
        &dock.token_program,
        5,
    );
    let with_a_new_vault = captain_does(&mut dock, EXPIRY + 2, withdraw);
    assert_fails_with(with_a_new_vault, ErrorCode::VoyageClosed.into());
    assert_eq!(state(&dock).closed_at, EXPIRY);
}

#[test]
fn tokens_sent_to_the_vault_leave_with_the_captain() {
    for token_program in TOKEN_PROGRAMS {
        let mut dock = opened(token_program);
        let stranger = funded_wallet(&mut dock.svm);
        let from = token_account(
            &mut dock.svm,
            &stranger,
            &stranger.pubkey(),
            &dock.mint,
            &dock.token_program,
            5,
        );
        let dust = spl_token_2022::instruction::transfer_checked(
            &dock.token_program,
            &from,
            &dock.mint,
            &dock.vault(),
            &stranger.pubkey(),
            &[],
            5,
            6,
        )
        .expect("a transfer");
        send(&mut dock.svm, &stranger, &[dust]).expect("send dust to the vault");

        let exit: CaptainExited = event(captain_does(&mut dock, EXPIRY, withdraw));

        assert_eq!(exit.amount, 1_005);
        assert_eq!(balance(&dock.svm, &dock.captain_token), BALANCE + 5);
        assert_eq!(state(&dock).total_staked, 1_000);
    }
}

/// Moves the captain's tokens away and closes their token account.
fn close_the_captain_token_account(dock: &mut Dock) {
    let owner = dock.captain.pubkey();
    let mut account = dock
        .svm
        .get_account(&dock.captain_token)
        .expect("token account");
    account.data[64..72].copy_from_slice(&0_u64.to_le_bytes());
    dock.svm
        .set_account(dock.captain_token, account)
        .expect("empty the account");
    let close = spl_token_2022::instruction::close_account(
        &dock.token_program,
        &dock.captain_token,
        &owner,
        &owner,
        &[],
    )
    .expect("a close instruction");
    send(&mut dock.svm, &dock.captain, &[close]).expect("close the token account");
}

#[test]
fn a_closed_token_account_of_the_captain_does_not_hide_the_passengers() {
    for token_program in TOKEN_PROGRAMS {
        let mut dock = opened(token_program);
        close_the_captain_token_account(&mut dock);

        let early = captain_does(&mut dock, NOW + 1, withdraw);
        assert_fails_with(early, ErrorCode::PassengersAboard.into());

        captain_does(&mut dock, EXPIRY, withdraw).expect("withdraw");
        assert_eq!(balance(&dock.svm, &dock.captain_token), 1_000);
    }
}

#[test]
fn a_listed_stock_goes_all_the_way_through_a_voyage() {
    let mut dock = stock_dock(STOCK_MINTS[0], None);
    dock.open(Terms::default()).expect("open the voyage");
    close_the_captain_token_account(&mut dock);
    let captain = dock.captain.pubkey();
    // The account is created for the second time: the transaction must not repeat.
    dock.svm.expire_blockhash();
    token_account(
        &mut dock.svm,
        &dock.captain,
        &captain,
        &dock.mint,
        &dock.token_program,
        500,
    );

    captain_does(&mut dock, NOW + 1, |dock, captain| {
        add_stake(dock, captain, 500)
    })
    .expect("add stake");
    captain_does(&mut dock, EXPIRY, withdraw).expect("withdraw");

    assert_eq!(balance(&dock.svm, &dock.captain_token), 1_500);
}

#[test]
fn a_stranger_cannot_touch_the_voyage_of_a_captain() {
    let honest: [fn(&Dock, &Pubkey) -> Instruction; 3] = [
        |dock, wallet| add_stake(dock, wallet, 1),
        sound_horn,
        withdraw,
    ];
    for (build, at) in honest.into_iter().zip([NOW, NOW, EXPIRY]) {
        let mut dock = opened(anchor_spl::token::ID);
        set_time(&mut dock.svm, at);
        let stranger: Keypair = funded_wallet(&mut dock.svm);
        token_account(
            &mut dock.svm,
            &stranger,
            &stranger.pubkey(),
            &dock.mint,
            &dock.token_program,
            10,
        );
        let instruction = build(&dock, &stranger.pubkey());

        let result = send(&mut dock.svm, &stranger, &[instruction]);

        assert_fails_with(result, AnchorError::ConstraintHasOne.into());
        assert_eq!(balance(&dock.svm, &dock.vault()), 1_000);
        assert_eq!((state(&dock).horn_ts, state(&dock).closed_at), (0, 0));
    }
}
