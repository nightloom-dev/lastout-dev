//! Decides which mints can be locked: nobody may be able to mint, freeze, tax or take away the locked tokens.
//! Tokenized stocks keep such powers with their issuer, so the known ones are listed by address.

use anchor_lang::{prelude::*, solana_program::program_option::COption};
use anchor_spl::token_2022::spl_token_2022::{
    extension::{
        transfer_hook::TransferHook, BaseStateWithExtensions, ExtensionType, StateWithExtensions,
    },
    state::Mint,
};

use crate::ErrorCode;

/// Listed by mint address, not by issuer: anybody can name a foreign address as an authority of a fake token.
pub const STOCK_MINTS: [Pubkey; 3] = [
    pubkey!("GooGLMvZtJZXHdNZy95RUrAMCCKxV6ghK3qE5ddBgVm5"), // GOOGL
    pubkey!("AAPLEDt8RpzPgXyhvFzkMBofvFSQw9gpeMCoUdPdLnB8"), // AAPL
    pubkey!("NKEda5nHhNGgjrE9nDdMvaEmkmJ96qqxzBVZEcKmjSg"),  // NKE
];

/// Fails with `MintNotAllowed` unless the mint can be locked. The account must belong to a token program.
pub fn check(mint: &AccountInfo) -> Result<()> {
    let data = mint.try_borrow_data()?;
    let state = StateWithExtensions::<Mint>::unpack(&data)?;

    if STOCK_MINTS.contains(mint.key) {
        // A transfer hook runs foreign code on every transfer, so the issuer must not have set one.
        if let Ok(hook) = state.get_extension::<TransferHook>() {
            require!(
                Option::<Pubkey>::from(hook.program_id).is_none(),
                ErrorCode::MintNotAllowed
            );
        }
        return Ok(());
    }

    require!(
        state.base.mint_authority == COption::None && state.base.freeze_authority == COption::None,
        ErrorCode::MintNotAllowed
    );
    // An extension that this build does not know cannot be read, and is refused too.
    let extensions = state
        .get_extension_types()
        .map_err(|_| error!(ErrorCode::MintNotAllowed))?;
    require!(
        extensions.iter().all(|extension| matches!(
            extension,
            ExtensionType::MetadataPointer
                | ExtensionType::TokenMetadata
                | ExtensionType::GroupPointer
                | ExtensionType::TokenGroup
                | ExtensionType::GroupMemberPointer
                | ExtensionType::TokenGroupMember
        )),
        ErrorCode::MintNotAllowed
    );
    Ok(())
}
