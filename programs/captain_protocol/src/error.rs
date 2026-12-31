use anchor_lang::prelude::*;

#[error_code]
pub enum ErrorCode {
    // Keep first: the web app recognizes this error by its code, 6000.
    #[msg("Passengers are still aboard: the headstart has not ended")]
    PassengersAboard,
    #[msg("This mint is not allowed")]
    MintNotAllowed,
    #[msg("The amount must be positive")]
    InvalidAmount,
    #[msg("The headstart is out of range")]
    InvalidHeadstart,
    #[msg("The maximum duration is out of range")]
    InvalidDuration,
    #[msg("The vault did not receive the expected amount")]
    AmountMismatch,
    #[msg("The horn has already sounded")]
    HornAlreadySounded,
    #[msg("The captain has already left this voyage")]
    VoyageClosed,
}
