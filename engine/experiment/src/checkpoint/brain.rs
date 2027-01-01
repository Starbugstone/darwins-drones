//! Take only the champion's brain out of a save, for the monthly challenge.

use super::{Checkpoint, Rules, Session, PILOT_BYTES, RULES};

impl Session {
    /// The weights of the saved champion, as little-endian `f32`. Nothing else in the save leaves the browser.
    pub fn champion_brain(bytes: &[u8]) -> Result<Vec<u8>, String> {
        let saved = Checkpoint::read(bytes)?;
        // Her mutation strength comes first. Only training needs it.
        Ok(saved.ranked[size_of::<f32>()..PILOT_BYTES].to_vec())
    }

    /// The name of all that a brain and the game that flies it must share: how
    /// Pip moves, what she senses in which order, and the network. Caves and
    /// rewards may differ.
    pub fn brain_kind() -> String {
        let Rules {
            motion,
            input_order,
            layout,
            ..
        } = RULES;
        format!("motion {motion}, inputs {input_order}, network {layout}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_the_weights_of_the_first_in_rank_leave_the_save() {
        let config =
            json!({"population":16, "generations":2, "style":"starter", "preset":"balanced"});
        let mut run = Session::new(&config.to_string(), 5).unwrap();
        run.advance(16);
        let mut save = run.checkpoint().unwrap();
        let brain = Session::champion_brain(&save).unwrap();
        let weights: Vec<u8> = run.parents[0]
            .weights
            .iter()
            .flat_map(|weight| weight.to_le_bytes())
            .collect();
        assert_eq!(brain.len(), 26_752);
        assert!(brain == weights);

        save[100] ^= 1;
        assert!(Session::champion_brain(&save).is_err());
    }

    /// A race takes brains of one kind only. The server has room for 40 characters.
    #[test]
    fn the_kind_changes_only_together_with_the_rules() {
        assert_eq!(Session::brain_kind(), "motion 7, inputs 3, network 3");
    }
}
