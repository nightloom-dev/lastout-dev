//! Shared setup of the program tests: a fresh in-process chain with the built program loaded.
//! Each test file uses its own part of these helpers.
#![allow(dead_code)]

use anchor_lang::{
    __private::base64::{engine::general_purpose::STANDARD, Engine},
    prelude::{Clock, Pubkey},
    solana_program::{instruction::Instruction, program_option::COption, program_pack::Pack},
    AccountDeserialize, AnchorDeserialize, Discriminator, InstructionData, ToAccountMetas,
};
use anchor_spl::{
    associated_token::{
        get_associated_token_address_with_program_id, spl_associated_token_account,
    },
    token_2022::spl_token_2022::{
        extension::{
            BaseStateWithExtensionsMut, ExtensionType, StateWithExtensions, StateWithExtensionsMut,
        },
        state::{Account as TokenAccount, Mint},
    },
    token_2022::{
        self,
        spl_token_2022::extension::{
            pausable::PausableConfig, permanent_delegate::PermanentDelegate,
            transfer_hook::TransferHook,
        },
    },
};
use captain_protocol::Voyage;
use litesvm::{types::TransactionResult, LiteSVM};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_signer::Signer;
use solana_transaction::Transaction;

const PROGRAM_SO: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../target/deploy/captain_protocol.so"
);

pub fn new_chain() -> LiteSVM {
    let mut svm = LiteSVM::new();
    svm.add_program_from_file(captain_protocol::ID, PROGRAM_SO)
        .expect("build the program first: npm run build:program");
    svm
}

pub fn funded_wallet(svm: &mut LiteSVM) -> Keypair {
    let wallet = Keypair::new();
    svm.airdrop(&wallet.pubkey(), 10_000_000_000)
        .expect("airdrop");
    wallet
}

pub fn send(svm: &mut LiteSVM, payer: &Keypair, instructions: &[Instruction]) -> TransactionResult {
    let payer_key: Pubkey = payer.pubkey();
    let message = Message::new(instructions, Some(&payer_key));
    svm.send_transaction(Transaction::new(&[payer], message, svm.latest_blockhash()))
}

pub const TOKEN_PROGRAMS: [Pubkey; 2] = [anchor_spl::token::ID, anchor_spl::token_2022::ID];
pub const NOW: i64 = 1_800_000_000;
pub const BALANCE: u64 = 1_000_000;

pub fn set_time(svm: &mut LiteSVM, unix_timestamp: i64) {
    let mut clock: Clock = svm.get_sysvar();
    clock.unix_timestamp = unix_timestamp;
    svm.set_sysvar(&clock);
}

/// Writes an account as is: tests need mints and balances that no honest instruction could produce.
fn write_account(svm: &mut LiteSVM, address: Pubkey, owner: Pubkey, data: Vec<u8>) {
    svm.airdrop(&address, 1_000_000_000).expect("airdrop");
    let mut account = svm.get_account(&address).expect("funded account");
    account.owner = owner;
    account.data = data;
    svm.set_account(address, account).expect("write account");
}

/// What a mint looks like. The default has six decimals, no authorities and no extensions.
#[derive(Default)]
pub struct MintSpec {
    pub mint_authority: Option<Pubkey>,
    pub freeze_authority: Option<Pubkey>,
    pub extensions: Vec<ExtensionType>,
}

/// Writes a mint at `address`; `init` fills in the extensions listed in `spec`.
pub fn write_mint(
    svm: &mut LiteSVM,
    address: Pubkey,
    token_program: Pubkey,
    spec: MintSpec,
    init: impl FnOnce(&mut StateWithExtensionsMut<Mint>),
) {
    let base = Mint {
        mint_authority: spec.mint_authority.map_or(COption::None, COption::Some),
        freeze_authority: spec.freeze_authority.map_or(COption::None, COption::Some),
        supply: BALANCE,
        decimals: 6,
        is_initialized: true,
    };
    let data = if spec.extensions.is_empty() {
        let mut data = vec![0; Mint::LEN];
        base.pack_into_slice(&mut data);
        data
    } else {
        let len =
            ExtensionType::try_calculate_account_len::<Mint>(&spec.extensions).expect("length");
        let mut data = vec![0; len];
        let mut state =
            StateWithExtensionsMut::<Mint>::unpack_uninitialized(&mut data).expect("mint");
        init(&mut state);
        state.base = base;
        state.pack_base();
        state.init_account_type().expect("account type");
        data
    };
    write_account(svm, address, token_program, data);
}

/// A mint with no authorities and no extensions, which the program accepts.
pub fn plain_mint(svm: &mut LiteSVM, token_program: Pubkey) -> Pubkey {
    let address = Pubkey::new_unique();
    write_mint(svm, address, token_program, MintSpec::default(), |_| {});
    address
}

pub fn token_address(owner: &Pubkey, mint: &Pubkey, token_program: &Pubkey) -> Pubkey {
    get_associated_token_address_with_program_id(owner, mint, token_program)
}

/// Creates the associated token account of `owner` and puts `amount` tokens on it.
pub fn token_account(
    svm: &mut LiteSVM,
    payer: &Keypair,
    owner: &Pubkey,
    mint: &Pubkey,
    token_program: &Pubkey,
    amount: u64,
) -> Pubkey {
    let create = spl_associated_token_account::instruction::create_associated_token_account(
        &payer.pubkey(),
        owner,
        mint,
        token_program,
    );
    send(svm, payer, &[create]).expect("create the token account");
    let address = token_address(owner, mint, token_program);
    let mut account = svm.get_account(&address).expect("token account");
    let mut state =
        StateWithExtensionsMut::<TokenAccount>::unpack(&mut account.data).expect("account");
    state.base.amount = amount;
    state.pack_base();
    svm.set_account(address, account).expect("write balance");
    address
}

pub fn balance(svm: &LiteSVM, address: &Pubkey) -> u64 {
    let account = svm.get_account(address).expect("token account");
    StateWithExtensions::<TokenAccount>::unpack(&account.data)
        .expect("account")
        .base
        .amount
}

pub fn voyage_address(captain: &Pubkey, mint: &Pubkey, voyage_id: u64) -> Pubkey {
    let seeds = [
        captain_protocol::VOYAGE_SEED,
        captain.as_ref(),
        mint.as_ref(),
        &voyage_id.to_le_bytes(),
    ];
    Pubkey::find_program_address(&seeds, &captain_protocol::ID).0
}

pub fn read_voyage(svm: &LiteSVM, address: &Pubkey) -> Voyage {
    let account = svm.get_account(address).expect("voyage account");
    Voyage::try_deserialize(&mut account.data.as_slice()).expect("voyage")
}

/// The arguments of `open_voyage`.
#[derive(Clone, Copy)]
pub struct Terms {
    pub voyage_id: u64,
    pub amount: u64,
    pub headstart_secs: i64,
    pub max_duration_secs: i64,
}

impl Default for Terms {
    fn default() -> Self {
        Self {
            voyage_id: 7,
            amount: 1_000,
            headstart_secs: 120,
            max_duration_secs: 3_600,
        }
    }
}

pub fn open_voyage_instruction(
    captain: &Pubkey,
    mint: &Pubkey,
    token_program: &Pubkey,
    captain_token: &Pubkey,
    terms: Terms,
) -> Instruction {
    let voyage = voyage_address(captain, mint, terms.voyage_id);
    let accounts = captain_protocol::accounts::OpenVoyage {
        captain: *captain,
        mint: *mint,
        voyage,
        vault: token_address(&voyage, mint, token_program),
        captain_token: *captain_token,
        token_program: *token_program,
        associated_token_program: anchor_spl::associated_token::ID,
        system_program: anchor_lang::system_program::ID,
    };
    let data = captain_protocol::instruction::OpenVoyage {
        voyage_id: terms.voyage_id,
        amount: terms.amount,
        headstart_secs: terms.headstart_secs,
        max_duration_secs: terms.max_duration_secs,
    };
    Instruction::new_with_bytes(
        captain_protocol::ID,
        &data.data(),
        accounts.to_account_metas(None),
    )
}

/// A chain with a captain who holds `BALANCE` of `mint`.
pub struct Dock {
    pub svm: LiteSVM,
    pub captain: Keypair,
    pub mint: Pubkey,
    pub token_program: Pubkey,
    pub captain_token: Pubkey,
}

impl Dock {
    pub fn with_mint(
        token_program: Pubkey,
        make_mint: impl FnOnce(&mut LiteSVM) -> Pubkey,
    ) -> Self {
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

    pub fn plain(token_program: Pubkey) -> Self {
        Self::with_mint(token_program, |svm| plain_mint(svm, token_program))
    }

    pub fn open(&mut self, terms: Terms) -> TransactionResult {
        let instruction = open_voyage_instruction(
            &self.captain.pubkey(),
            &self.mint,
            &self.token_program,
            &self.captain_token,
            terms,
        );
        send(&mut self.svm, &self.captain, &[instruction])
    }

    pub fn voyage(&self) -> Pubkey {
        voyage_address(
            &self.captain.pubkey(),
            &self.mint,
            Terms::default().voyage_id,
        )
    }

    pub fn vault(&self) -> Pubkey {
        token_address(&self.voyage(), &self.mint, &self.token_program)
    }
}

pub fn assert_fails_with(result: TransactionResult, code: u32) {
    let failure = result.expect_err("the transaction must fail");
    let expected = format!("Custom({code})");
    assert!(
        format!("{:?}", failure.err).contains(&expected),
        "{:?}",
        failure.err
    );
}

/// The first event in the logs, which must be of type `E`.
pub fn event<E: Discriminator + AnchorDeserialize>(result: TransactionResult) -> E {
    let data = result
        .expect("a successful transaction")
        .logs
        .iter()
        .find_map(|line| line.strip_prefix("Program data: "))
        .map(|encoded| STANDARD.decode(encoded).expect("base64"))
        .expect("an event in the logs");
    let body = data.strip_prefix(E::DISCRIMINATOR).expect("another event");
    E::try_from_slice(body).expect("event fields")
}

pub fn token_2022_dock(address: Pubkey, spec: MintSpec, init: impl Fn(&mut MintState)) -> Dock {
    Dock::with_mint(token_2022::ID, |svm| {
        write_mint(svm, address, token_2022::ID, spec, |state| init(state));
        address
    })
}

pub type MintState<'data> =
    anchor_spl::token_2022::spl_token_2022::extension::StateWithExtensionsMut<
        'data,
        anchor_spl::token_2022::spl_token_2022::state::Mint,
    >;

/// The powers that the issuer of a tokenized stock keeps, with a transfer hook that points to `hook`.
pub fn stock_dock(address: Pubkey, hook: Option<Pubkey>) -> Dock {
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
