use dd_experiment::Session;
use wasm_bindgen::prelude::*;

/// Return JSON for the three fixed practice fixtures, independent of any session.
#[wasm_bindgen(js_name = practiceFixtures)]
pub fn practice_fixtures() -> String {
    dd_experiment::practice_fixtures()
}

/// Inspect the current champion and any earlier comparison winner as JSON.
#[wasm_bindgen(js_name = inspectChampion)]
pub fn inspect_champion(bytes: &[u8]) -> Result<String, String> {
    Session::inspect_champion(bytes)
}

/// Fly the saved champion again and report what it sensed, as JSON.
#[wasm_bindgen(js_name = replayChampion)]
pub fn replay_champion(bytes: &[u8]) -> Result<String, String> {
    Session::replay_champion(bytes)
}

/// Fly the saved champion and the bot from before its training in the same fresh caves, as JSON.
#[wasm_bindgen(js_name = measureChanges)]
pub fn measure_changes(bytes: &[u8]) -> Result<String, String> {
    Session::measure_changes(bytes)
}

#[wasm_bindgen]
pub struct Practice(Session);

#[wasm_bindgen]
impl Practice {
    #[wasm_bindgen(constructor)]
    pub fn new(
        #[wasm_bindgen(js_name = configJson)] config_json: &str,
        seed: u32,
    ) -> Result<Self, String> {
        Session::new(config_json, seed).map(Self)
    }

    pub fn advance(&mut self, count: u32) -> String {
        self.0.advance(count)
    }

    #[wasm_bindgen(js_name = enableLeadEvents)]
    pub fn enable_lead_events(&mut self) {
        self.0.enable_lead_events();
    }

    #[wasm_bindgen(js_name = setVisible)]
    pub fn set_visible(&mut self, count: u32) {
        self.0.set_visible(count);
    }

    pub fn checkpoint(&self) -> Result<Vec<u8>, String> {
        self.0.checkpoint()
    }

    pub fn resume(bytes: &[u8]) -> Result<Self, String> {
        Session::resume(bytes).map(Self)
    }

    #[wasm_bindgen(js_name = continueOn)]
    pub fn continue_on(
        bytes: &[u8],
        #[wasm_bindgen(js_name = configJson)] config_json: &str,
        seed: u32,
    ) -> Result<Self, String> {
        Session::continue_on(bytes, config_json, seed).map(Self)
    }
}
