//! Locks a captain's position until a public horn and the headstart that follows it.

use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token_interface::{
        close_account, transfer_checked, CloseAccount, Mint, TokenAccount, TokenInterface,
        TransferChecked,
    },
};

mod error;
pub mod mint;
mod state;

pub use error::ErrorCode;
pub use state::Voyage;

// Placeholder: nobody holds the key of this address. It is replaced by the real program id before the first deploy.
declare_id!("7CtSFwvaun5DbnRmUz1cvYNDE1atMBJJwb4SdnQczznq");

pub const VOYAGE_SEED: &[u8] = b"voyage";

pub const MIN_HEADSTART_SECS: i64 = 60;
pub const MAX_HEADSTART_SECS: i64 = 600;
/// The shortest voyage is this long, or two headstarts if that is longer.
pub const MIN_DURATION_SECS: i64 = 900;
pub const MAX_DURATION_SECS: i64 = 604_800;

#[program]
pub mod captain_protocol {
    use super::*;

    /// Creates a voyage and locks `amount` of the captain's tokens in its vault.
    pub fn open_voyage(
        ctx: Context<OpenVoyage>,
        voyage_id: u64,
        amount: u64,
        headstart_secs: i64,
        max_duration_secs: i64,
    ) -> Result<()> {
        require!(amount > 0, ErrorCode::InvalidAmount);
        require!(
            (MIN_HEADSTART_SECS..=MAX_HEADSTART_SECS).contains(&headstart_secs),
            ErrorCode::InvalidHeadstart
        );
        let min_duration = MIN_DURATION_SECS.max(2 * headstart_secs);
        require!(
            (min_duration..=MAX_DURATION_SECS).contains(&max_duration_secs),
            ErrorCode::InvalidDuration
        );
        mint::check(&ctx.accounts.mint.to_account_info())?;

        deposit(
            &ctx.accounts.token_program,
            &ctx.accounts.captain_token,
            &ctx.accounts.mint,
            &mut ctx.accounts.vault,
            &ctx.accounts.captain,
            amount,
        )?;

        let now = Clock::get()?.unix_timestamp;
        let voyage = &mut ctx.accounts.voyage;
        voyage.set_inner(Voyage {
            captain: ctx.accounts.captain.key(),
            mint: ctx.accounts.mint.key(),
            token_program: ctx.accounts.token_program.key(),
            voyage_id,
            initial_amount: amount,
            total_staked: amount,
            headstart_secs,
            created_at: now,
            max_expiry_ts: now + max_duration_secs,
            horn_ts: 0,
            closed_at: 0,
            bump: ctx.bumps.voyage,
        });

        emit!(VoyageOpened {
            voyage: voyage.key(),
            captain: voyage.captain,
            mint: voyage.mint,
            voyage_id,
            amount,
            headstart_secs,
            created_at: voyage.created_at,
            max_expiry_ts: voyage.max_expiry_ts,
        });
        Ok(())
    }

    /// Locks `amount` more tokens. Possible only until the horn.
    pub fn add_stake(ctx: Context<AddStake>, amount: u64) -> Result<()> {
        require!(amount > 0, ErrorCode::InvalidAmount);
        require_no_horn(&ctx.accounts.voyage, Clock::get()?.unix_timestamp)?;
        deposit(
            &ctx.accounts.token_program,
            &ctx.accounts.captain_token,
            &ctx.accounts.mint,
            &mut ctx.accounts.vault,
            &ctx.accounts.captain,
            amount,
        )?;

        let voyage = &mut ctx.accounts.voyage;
        voyage.total_staked += amount;
        emit!(StakeAdded {
            voyage: voyage.key(),
            amount,
            total_staked: voyage.total_staked,
        });
        Ok(())
    }

    /// Announces that the captain is leaving. The position unlocks one headstart later.
    pub fn sound_horn(ctx: Context<SoundHorn>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let voyage = &mut ctx.accounts.voyage;
        require_no_horn(voyage, now)?;
        voyage.horn_ts = now;
        emit!(HornSounded {
            voyage: voyage.key(),
            horn_ts: now,
            unlock_ts: voyage.unlock_ts(),
        });
        Ok(())
    }

    /// Returns everything in the vault to the captain and closes it, once the headstart is over.
    pub fn withdraw(ctx: Context<Withdraw>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let voyage = &ctx.accounts.voyage;
        require!(voyage.closed_at == 0, ErrorCode::VoyageClosed);
        require!(now >= voyage.unlock_ts(), ErrorCode::PassengersAboard);

        let voyage_id = voyage.voyage_id.to_le_bytes();
        let seeds: &[&[u8]] = &[
            VOYAGE_SEED,
            voyage.captain.as_ref(),
            voyage.mint.as_ref(),
            &voyage_id,
            &[voyage.bump],
        ];
        // The balance, not `total_staked`: anybody can send tokens to the vault, and it must still close.
        let amount = ctx.accounts.vault.amount;
        transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.vault.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.captain_token.to_account_info(),
                    authority: voyage.to_account_info(),
                },
                &[seeds],
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;
        close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            CloseAccount {
                account: ctx.accounts.vault.to_account_info(),
                destination: ctx.accounts.captain.to_account_info(),
                authority: voyage.to_account_info(),
            },
            &[seeds],
        ))?;

        let voyage = &mut ctx.accounts.voyage;
        voyage.closed_at = now;
        emit!(CaptainExited {
            voyage: voyage.key(),
            amount,
            closed_at: now,
        });
        Ok(())
    }
}

/// The horn sounds once: by the captain, or by itself when the voyage runs out.
fn require_no_horn(voyage: &Voyage, now: i64) -> Result<()> {
    require!(
        voyage.horn_ts == 0 && now < voyage.auto_horn_ts(),
        ErrorCode::HornAlreadySounded
    );
    Ok(())
}

/// Moves `amount` from the captain to the vault and checks that all of it arrived.
fn deposit<'info>(
    token_program: &Interface<'info, TokenInterface>,
    captain_token: &InterfaceAccount<'info, TokenAccount>,
    mint: &InterfaceAccount<'info, Mint>,
    vault: &mut InterfaceAccount<'info, TokenAccount>,
    captain: &Signer<'info>,
    amount: u64,
) -> Result<()> {
    // The vault may already hold tokens that somebody sent to it, so only the increase counts.
    let balance_before = vault.amount;
    transfer_checked(
        CpiContext::new(
            token_program.key(),
            TransferChecked {
                from: captain_token.to_account_info(),
                mint: mint.to_account_info(),
                to: vault.to_account_info(),
                authority: captain.to_account_info(),
            },
        ),
        amount,
        mint.decimals,
    )?;
    vault.reload()?;
    require!(
        vault.amount.checked_sub(balance_before) == Some(amount),
        ErrorCode::AmountMismatch
    );
    Ok(())
}

#[derive(Accounts)]
#[instruction(voyage_id: u64)]
pub struct OpenVoyage<'info> {
    #[account(mut)]
    pub captain: Signer<'info>,
    #[account(mint::token_program = token_program)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        init,
        payer = captain,
        space = 8 + Voyage::INIT_SPACE,
        seeds = [VOYAGE_SEED, captain.key().as_ref(), mint.key().as_ref(), &voyage_id.to_le_bytes()],
        bump
    )]
    pub voyage: Account<'info, Voyage>,
    // Anybody can create an associated token account, so requiring a new one would let a stranger block the voyage.
    #[account(
        init_if_needed,
        payer = captain,
        associated_token::mint = mint,
        associated_token::authority = voyage,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = captain,
        token::token_program = token_program
    )]
    pub captain_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AddStake<'info> {
    pub captain: Signer<'info>,
    #[account(mint::token_program = token_program)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, has_one = captain, has_one = mint, has_one = token_program)]
    pub voyage: Account<'info, Voyage>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = voyage,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = captain,
        token::token_program = token_program
    )]
    pub captain_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct SoundHorn<'info> {
    pub captain: Signer<'info>,
    #[account(mut, has_one = captain)]
    pub voyage: Account<'info, Voyage>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    #[account(mut)]
    pub captain: Signer<'info>,
    #[account(mint::token_program = token_program)]
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, has_one = captain, has_one = mint, has_one = token_program)]
    pub voyage: Account<'info, Voyage>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = voyage,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    // Created if the captain closed it: an early attempt must fail with `PassengersAboard`, not for a missing account.
    #[account(
        init_if_needed,
        payer = captain,
        associated_token::mint = mint,
        associated_token::authority = captain,
        associated_token::token_program = token_program
    )]
    pub captain_token: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[event]
pub struct VoyageOpened {
    pub voyage: Pubkey,
    pub captain: Pubkey,
    pub mint: Pubkey,
    pub voyage_id: u64,
    pub amount: u64,
    pub headstart_secs: i64,
    pub created_at: i64,
    pub max_expiry_ts: i64,
}

#[event]
pub struct StakeAdded {
    pub voyage: Pubkey,
    pub amount: u64,
    pub total_staked: u64,
}

#[event]
pub struct HornSounded {
    pub voyage: Pubkey,
    pub horn_ts: i64,
    pub unlock_ts: i64,
}

#[event]
pub struct CaptainExited {
    pub voyage: Pubkey,
    pub amount: u64,
    pub closed_at: i64,
}
