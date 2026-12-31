mod common;

use anchor_lang::{
    __private::base64::{engine::general_purpose::STANDARD, Engine},
    error::ErrorCode as AnchorError,
    prelude::Pubkey,
    AnchorDeserialize, Discriminator,
};
use anchor_spl::token_2022::{
    self,
    spl_token_2022::extension::{
        metadata_pointer::MetadataPointer, pausable::PausableConfig,
        permanent_delegate::PermanentDelegate, transfer_fee::TransferFeeConfig,
        transfer_hook::TransferHook, BaseStateWithExtensionsMut, ExtensionType,
    },
};
use captain_protocol::{mint::STOCK_MINTS, ErrorCode, VoyageOpened};
use common::*;
use litesvm::{types::TransactionResult, LiteSVM};
use solana_keypair::Keypair;
use solana_signer::Signer;

/// A chain with a captain who holds `BALANCE` of `mint`.
struct Dock {
    svm: LiteSVM,
    captain: Keypair,
    mint: Pubkey,
    token_program: Pubkey,
    captain_token: Pubkey,
}

impl Dock {
    fn with_mint(token_program: Pubkey, make_mint: impl FnOnce(&mut LiteSVM) -> Pubkey) -> Self {
        let mut svm = new_chain();
        set_time(&mut svm, NOW);
        let captain = funded_wallet(&mut svm);
        let mint = make_mint(&mut svm);
        let owner = captain.pubkey();
        let captain_token =
            token_account(&mut svm, &captain, &owner, &mint, &token_program, BALANCE);
        Self {
            svm,
            captain,
            mint,
            token_program,
            captain_token,
        }
    }

    fn plain(token_program: Pubkey) -> Self {
        Self::with_mint(token_program, |svm| plain_mint(svm, token_program))
    }

    fn open(&mut self, terms: Terms) -> TransactionResult {
        let instruction = open_voyage_instruction(
            &self.captain.pubkey(),
            &self.mint,
            &self.token_program,
            &self.captain_token,
            terms,
        );
        send(&mut self.svm, &self.captain, &[instruction])
    }

    fn voyage(&self) -> Pubkey {
        voyage_address(
            &self.captain.pubkey(),
            &self.mint,
            Terms::default().voyage_id,
        )
    }

    fn vault(&self) -> Pubkey {
        token_address(&self.voyage(), &self.mint, &self.token_program)
    }
}

fn assert_fails_with(result: TransactionResult, code: u32) {
    let failure = result.expect_err("the transaction must fail");
    let expected = format!("Custom({code})");
    assert!(
        format!("{:?}", failure.err).contains(&expected),
        "{:?}",
        failure.err
    );
}

fn token_2022_dock(address: Pubkey, spec: MintSpec, init: impl Fn(&mut MintState)) -> Dock {
    Dock::with_mint(token_2022::ID, |svm| {
        write_mint(svm, address, token_2022::ID, spec, |state| init(state));
        address
    })
}

type MintState<'data> = anchor_spl::token_2022::spl_token_2022::extension::StateWithExtensionsMut<
    'data,
    anchor_spl::token_2022::spl_token_2022::state::Mint,
>;

/// The powers that the issuer of a tokenized stock keeps, with a transfer hook that points to `hook`.
fn stock_dock(address: Pubkey, hook: Option<Pubkey>) -> Dock {
    let issuer = Pubkey::new_unique();
    let spec = MintSpec {
        mint_authority: Some(issuer),
        freeze_authority: Some(issuer),
        extensions: vec![
            ExtensionType::PermanentDelegate,
            ExtensionType::Pausable,
            ExtensionType::TransferHook,
        ],
    };
    token_2022_dock(address, spec, |state| {
        state
            .init_extension::<PermanentDelegate>(true)
            .unwrap()
            .delegate = Some(issuer).try_into().unwrap();
        state.init_extension::<PausableConfig>(true).unwrap();
        state
            .init_extension::<TransferHook>(true)
            .unwrap()
            .program_id = hook.try_into().unwrap();
    })
}

#[test]
fn a_voyage_opens_with_both_token_programs() {
    for token_program in TOKEN_PROGRAMS {
        let mut dock = Dock::plain(token_program);

        dock.open(Terms::default()).expect("open the voyage");

        let voyage = read_voyage(&dock.svm, &dock.voyage());
        assert_eq!(voyage.captain, dock.captain.pubkey());
        assert_eq!(voyage.mint, dock.mint);
        assert_eq!(voyage.token_program, token_program);
        assert_eq!(
            (voyage.voyage_id, voyage.initial_amount, voyage.total_staked),
            (7, 1_000, 1_000)
        );
        assert_eq!((voyage.headstart_secs, voyage.created_at), (120, NOW));
        assert_eq!(
            (voyage.max_expiry_ts, voyage.horn_ts, voyage.closed_at),
            (NOW + 3_600, 0, 0)
        );
        assert_eq!(balance(&dock.svm, &dock.vault()), 1_000);
        assert_eq!(balance(&dock.svm, &dock.captain_token), BALANCE - 1_000);
    }
}

#[test]
fn opening_a_voyage_announces_it() {
    let mut dock = Dock::plain(anchor_spl::token::ID);

    let logs = dock.open(Terms::default()).expect("open the voyage").logs;

    let data = logs
        .iter()
        .find_map(|line| line.strip_prefix("Program data: "))
        .map(|encoded| STANDARD.decode(encoded).expect("base64"))
        .expect("an event in the logs");
    let body = data
        .strip_prefix(VoyageOpened::DISCRIMINATOR)
        .expect("a VoyageOpened event");
    let event = VoyageOpened::try_from_slice(body).expect("event fields");
    assert_eq!(event.voyage, dock.voyage());
    assert_eq!(event.captain, dock.captain.pubkey());
    assert_eq!(event.mint, dock.mint);
    assert_eq!(
        (event.voyage_id, event.amount, event.headstart_secs),
        (7, 1_000, 120)
    );
    assert_eq!((event.created_at, event.max_expiry_ts), (NOW, NOW + 3_600));
}

#[test]
fn the_headstart_and_the_duration_are_accepted_up_to_their_bounds() {
    for (headstart_secs, max_duration_secs) in [(60, 900), (60, 604_800), (450, 900), (600, 1_200)]
    {
        let mut dock = Dock::plain(anchor_spl::token::ID);
        let terms = Terms {
            headstart_secs,
            max_duration_secs,
            ..Terms::default()
        };

        dock.open(terms).unwrap_or_else(|failure| {
            panic!("{headstart_secs}/{max_duration_secs}: {:?}", failure.err)
        });
    }
}

#[test]
fn terms_out_of_bounds_are_rejected() {
    let cases = [
        (0, 120, 3_600, ErrorCode::InvalidAmount),
        (1_000, 59, 3_600, ErrorCode::InvalidHeadstart),
        (1_000, 601, 3_600, ErrorCode::InvalidHeadstart),
        (1_000, 60, 899, ErrorCode::InvalidDuration),
        (1_000, 600, 1_199, ErrorCode::InvalidDuration),
        (1_000, 60, 604_801, ErrorCode::InvalidDuration),
    ];
    for (amount, headstart_secs, max_duration_secs, error) in cases {
        let mut dock = Dock::plain(anchor_spl::token::ID);
        let terms = Terms {
            amount,
            headstart_secs,
            max_duration_secs,
            ..Terms::default()
        };

        assert_fails_with(dock.open(terms), error.into());
    }
}

#[test]
fn a_mint_that_can_still_be_minted_or_frozen_is_rejected() {
    let authority = Some(Pubkey::new_unique());
    for token_program in TOKEN_PROGRAMS {
        for (mint_authority, freeze_authority) in [(authority, None), (None, authority)] {
            let mut dock = Dock::with_mint(token_program, |svm| {
                let address = Pubkey::new_unique();
                let spec = MintSpec {
                    mint_authority,
                    freeze_authority,
                    ..MintSpec::default()
                };
                write_mint(svm, address, token_program, spec, |_| {});
                address
            });

            assert_fails_with(
                dock.open(Terms::default()),
                ErrorCode::MintNotAllowed.into(),
            );
        }
    }
}

#[test]
fn a_mint_with_a_transfer_fee_or_a_permanent_delegate_is_rejected() {
    for extension in [
        ExtensionType::TransferFeeConfig,
        ExtensionType::PermanentDelegate,
    ] {
        let spec = MintSpec {
            extensions: vec![extension],
            ..MintSpec::default()
        };
        let mut dock = token_2022_dock(Pubkey::new_unique(), spec, |state| {
            if extension == ExtensionType::TransferFeeConfig {
                state.init_extension::<TransferFeeConfig>(true).unwrap();
            } else {
                state.init_extension::<PermanentDelegate>(true).unwrap();
            }
        });

        assert_fails_with(
            dock.open(Terms::default()),
            ErrorCode::MintNotAllowed.into(),
        );
    }
}

#[test]
fn a_mint_that_only_describes_itself_is_accepted() {
    let spec = MintSpec {
        extensions: vec![ExtensionType::MetadataPointer],
        ..MintSpec::default()
    };
    let mut dock = token_2022_dock(Pubkey::new_unique(), spec, |state| {
        state.init_extension::<MetadataPointer>(true).unwrap();
    });

    dock.open(Terms::default()).expect("open the voyage");
}

#[test]
fn listed_stocks_are_accepted_while_their_transfer_hook_is_empty() {
    for stock in STOCK_MINTS {
        let mut dock = stock_dock(stock, None);

        dock.open(Terms::default()).expect("open the voyage");

        assert_eq!(balance(&dock.svm, &dock.vault()), 1_000);
    }
}

#[test]
fn a_listed_stock_with_a_transfer_hook_program_is_rejected() {
    let mut dock = stock_dock(STOCK_MINTS[0], Some(Pubkey::new_unique()));

    assert_fails_with(
        dock.open(Terms::default()),
        ErrorCode::MintNotAllowed.into(),
    );
}

#[test]
fn the_powers_of_a_stock_issuer_are_refused_at_any_other_address() {
    let mut dock = stock_dock(Pubkey::new_unique(), None);

    assert_fails_with(
        dock.open(Terms::default()),
        ErrorCode::MintNotAllowed.into(),
    );
}

#[test]
fn a_vault_that_receives_less_than_the_amount_fails_the_voyage() {
    // Only a listed stock can get this far with a fee: its extensions are otherwise up to the issuer.
    let spec = MintSpec {
        extensions: vec![ExtensionType::TransferFeeConfig],
        ..MintSpec::default()
    };
    let mut dock = token_2022_dock(STOCK_MINTS[0], spec, |state| {
        let config = state.init_extension::<TransferFeeConfig>(true).unwrap();
        for fee in [
            &mut config.older_transfer_fee,
            &mut config.newer_transfer_fee,
        ] {
            fee.transfer_fee_basis_points = 100.into();
            fee.maximum_fee = u64::MAX.into();
        }
    });

    assert_fails_with(
        dock.open(Terms::default()),
        ErrorCode::AmountMismatch.into(),
    );
}

#[test]
fn tokens_sent_to_the_vault_beforehand_do_not_block_the_voyage() {
    for token_program in TOKEN_PROGRAMS {
        let mut dock = Dock::plain(token_program);
        let voyage = dock.voyage();
        token_account(
            &mut dock.svm,
            &dock.captain,
            &voyage,
            &dock.mint,
            &token_program,
            5,
        );

        dock.open(Terms::default()).expect("open the voyage");

        assert_eq!(balance(&dock.svm, &dock.vault()), 1_005);
        assert_eq!(read_voyage(&dock.svm, &voyage).total_staked, 1_000);
    }
}

#[test]
fn a_wallet_cannot_lock_the_tokens_of_another() {
    let mut dock = Dock::plain(anchor_spl::token::ID);
    let stranger = funded_wallet(&mut dock.svm);
    let instruction = open_voyage_instruction(
        &stranger.pubkey(),
        &dock.mint,
        &dock.token_program,
        &dock.captain_token,
        Terms::default(),
    );

    let result = send(&mut dock.svm, &stranger, &[instruction]);

    assert_fails_with(result, AnchorError::ConstraintTokenOwner.into());
}

#[test]
fn the_passengers_aboard_error_keeps_the_code_the_web_app_reads() {
    assert_eq!(u32::from(ErrorCode::PassengersAboard), 6000);
}
