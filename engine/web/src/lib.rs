use dd_experiment::Session;
use wasm_bindgen::prelude::*;

/// Return JSON for the three fixed practice fixtures, independent of any session.
#[wasm_bindgen(js_name = practiceFixtures)]
pub fn practice_fixtures() -> String {
    dd_experiment::practice_fixtures()
}

/// Illustrate one custom practice plan without creating a training session.
#[wasm_bindgen(js_name = previewRooms)]
pub fn preview_rooms(
    #[wasm_bindgen(js_name = routeJson)] route_json: &str,
    #[wasm_bindgen(js_name = caveSeed)] cave_seed: u32,
) -> Result<String, String> {
    dd_experiment::preview_rooms(route_json, cave_seed)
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

#[wasm_bindgen(js_name = measureMemory)]
pub fn measure_memory(bytes: &[u8], plan: &str) -> Result<String, String> {
    Session::measure_memory(bytes, plan)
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

    #[wasm_bindgen(js_name = setMemories)]
    pub fn set_memories(&mut self, plans: Vec<String>) -> Result<(), String> {
        self.0.set_memories(&plans)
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

/// Take only the champion's brain out of a save, for the monthly challenge.
#[wasm_bindgen(js_name = championBrain)]
pub fn champion_brain(bytes: &[u8]) -> Result<Vec<u8>, String> {
    Session::champion_brain(bytes)
}

/// Name the kind of brain that this engine flies. A race takes one kind only.
#[wasm_bindgen(js_name = brainKind)]
pub fn brain_kind() -> String {
    Session::brain_kind()
}

/// The cave of a monthly challenge. Only the server ever has one.
#[wasm_bindgen]
pub struct OfficialCave(dd_experiment::OfficialCave);

#[wasm_bindgen]
impl OfficialCave {
    #[wasm_bindgen(constructor)]
    pub fn new(file: &[u8]) -> Result<Self, String> {
        dd_experiment::OfficialCave::read(file).map(Self)
    }

    pub fn fly(&self, brain: &[u8]) -> Result<OfficialFlight, String> {
        self.0.fly(brain).map(OfficialFlight)
    }
}

#[wasm_bindgen]
pub struct OfficialFlight(dd_experiment::OfficialFlight);

#[wasm_bindgen]
impl OfficialFlight {
    #[wasm_bindgen(getter)]
    pub fn summary(&self) -> String {
        self.0.summary.clone()
    }

    #[wasm_bindgen(getter)]
    pub fn recording(&self) -> Vec<u8> {
        self.0.recording.clone()
    }
}
