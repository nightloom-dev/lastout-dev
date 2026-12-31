//! Locks a captain's position until a public horn and the headstart that follows it.

use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token_interface::{transfer_checked, Mint, TokenAccount, TokenInterface, TransferChecked},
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

        // The vault may already exist and hold tokens that somebody sent to it, so only the increase counts.
        let balance_before = ctx.accounts.vault.amount;
        transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.captain_token.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.captain.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;
        ctx.accounts.vault.reload()?;
        require!(
            ctx.accounts.vault.amount.checked_sub(balance_before) == Some(amount),
            ErrorCode::AmountMismatch
        );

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
