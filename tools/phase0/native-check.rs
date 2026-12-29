// Compile off-host for the hosting account's Linux architecture.
// Only checks whether this one-shot native Rust binary can run.
fn main() {
    let ticks = 120_u32 * 120;
    let decisions = (0..ticks).filter(|&tick| tick % 4 == 0).count();
    assert_eq!(decisions, 3600);
    println!("PASS native-rust ticks={ticks} decisions={decisions}");
}
