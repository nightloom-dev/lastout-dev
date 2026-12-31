use anchor_lang::prelude::*;

/// One locked position. It stays after the captain leaves, as the history of the voyage.
#[account]
#[derive(InitSpace)]
pub struct Voyage {
    pub captain: Pubkey,
    pub mint: Pubkey,
    pub token_program: Pubkey,
    pub voyage_id: u64,
    pub initial_amount: u64,
    pub total_staked: u64,
    pub headstart_secs: i64,
    pub created_at: i64,
    pub max_expiry_ts: i64,
    /// Zero until the horn.
    pub horn_ts: i64,
    /// Zero while the position is locked.
    pub closed_at: i64,
    pub bump: u8,
}

impl Voyage {
    pub fn auto_horn_ts(&self) -> i64 {
        self.max_expiry_ts - self.headstart_secs
    }

    /// The moment from which the captain can take the position back.
    pub fn unlock_ts(&self) -> i64 {
        let auto = self.auto_horn_ts();
        let horn = if self.horn_ts > 0 {
            self.horn_ts.min(auto)
        } else {
            auto
        };
        horn + self.headstart_secs
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn voyage(horn_ts: i64) -> Voyage {
        Voyage {
            captain: Pubkey::default(),
            mint: Pubkey::default(),
            token_program: Pubkey::default(),
            voyage_id: 0,
            initial_amount: 1,
            total_staked: 1,
            headstart_secs: 60,
            created_at: 1_000,
            max_expiry_ts: 2_000,
            horn_ts,
            closed_at: 0,
            bump: 255,
        }
    }

    #[test]
    fn without_a_horn_the_position_unlocks_at_the_expiry() {
        assert_eq!(voyage(0).auto_horn_ts(), 1_940);
        assert_eq!(voyage(0).unlock_ts(), 2_000);
    }

    #[test]
    fn a_horn_unlocks_the_position_one_headstart_later() {
        assert_eq!(voyage(1_500).unlock_ts(), 1_560);
    }

    #[test]
    fn a_horn_after_the_automatic_one_does_not_delay_the_unlock() {
        assert_eq!(voyage(1_990).unlock_ts(), 2_000);
    }
}
