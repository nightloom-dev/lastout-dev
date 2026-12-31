//! The clients build instructions from the IDL, so the committed file must match the program.
//! `UPDATE_IDL=1 cargo test --locked --features idl-build --test idl` writes it again.
#![cfg(feature = "idl-build")]

use anchor_lang::idl::{build::IdlBuilder, serde_json};
use std::{env, fs, path::Path};

#[test]
fn the_committed_idl_matches_the_program() {
    // The builder passes a set toolchain to cargo as the literal text "+{toolchain}", which cargo refuses.
    env::remove_var("RUSTUP_TOOLCHAIN");
    let program = Path::new(env!("CARGO_MANIFEST_DIR"));
    let idl = IdlBuilder::new()
        .program_path(program.into())
        .cargo_args(vec!["--lib".into(), "--locked".into()])
        .build()
        .unwrap();
    let built = serde_json::to_string_pretty(&idl).unwrap() + "\n";

    let file = program.join("../../packages/core/src/idl.json");
    if env::var("UPDATE_IDL").is_ok() {
        fs::write(&file, &built).unwrap();
    }
    assert!(
        fs::read_to_string(&file).unwrap_or_default() == built,
        "packages/core/src/idl.json is out of date: run this test with UPDATE_IDL=1"
    );
}
