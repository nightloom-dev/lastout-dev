//! `verify-build` run against stand-ins for Docker and solana-verify: what it builds, prints and exits with.

use std::{env, fs, os::unix::fs::PermissionsExt, path::Path, process::Command};

/// Builds "the binary" out of the manifest it was given; the RPC address chooses the hash of the deployed program.
const SOLANA_VERIFY: &str = r#"#!/usr/bin/env bash
case "$*" in
  build*) [ -z "${NO_BINARY-}" ] || exit 0; mkdir -p "${@: -1}/target/deploy" && cp "${@: -1}/Cargo.toml" "${@: -1}/target/deploy/captain_protocol.so" ;;
  get-executable-hash*) echo aaaa ;;
  "--url same "*) echo aaaa ;;
  "--url other "*) echo bbbb ;;
  *) exit 1 ;;
esac
"#;

fn program(path: &Path, body: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, body).unwrap();
    fs::set_permissions(path, fs::Permissions::from_mode(0o755)).unwrap();
}

fn git(repo: &Path, args: &[&str]) {
    let done = Command::new("git")
        .args(["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"])
        .args(args)
        .current_dir(repo)
        .status()
        .unwrap();
    assert!(done.success());
}

#[test]
fn exit_code_and_output_follow_the_comparison() {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("verify-build");
    let _ = fs::remove_dir_all(&root);
    let repo = root.join("repo");
    let script = repo.join("programs/captain_protocol/verify-build");
    program(&script, &fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("verify-build")).unwrap());
    program(&root.join("home/.local/share/solana-verify-0.6.2/bin/solana-verify"), SOLANA_VERIFY);
    program(&root.join("bin/docker"), "#!/bin/sh\n");
    fs::write(repo.join("Cargo.toml"), "committed").unwrap();
    fs::write(repo.join("Cargo.lock"), "").unwrap();
    git(&repo, &["init", "-q"]);
    git(&repo, &["add", "."]);
    git(&repo, &["commit", "-qm", "init"]);
    fs::write(repo.join("Cargo.toml"), "local edit").unwrap();

    let run_with = |args: &[&str], envs: &[(&str, &str)]| {
        let path = format!("{}:{}", root.join("bin").display(), env::var("PATH").unwrap());
        let out = Command::new(&script).args(args).env("HOME", root.join("home")).env("PATH", path).envs(envs.iter().copied()).output().unwrap();
        (out.status.code().unwrap(), String::from_utf8(out.stdout).unwrap())
    };
    let run = |args: &[&str]| run_with(args, &[]);

    let (code, out) = run(&[]);
    assert_eq!(code, 0);
    assert!(out.contains("built:    aaaa") && !out.contains("deployed"), "{out}");
    assert_eq!(fs::read_to_string(repo.join("target/verifiable/captain_protocol.so")).unwrap(), "committed");

    let (code, out) = run(&["address", "same"]);
    assert_eq!(code, 0);
    assert!(out.ends_with("MATCH\n") && !out.contains("MISMATCH"), "{out}");

    let (code, out) = run(&["address", "other"]);
    assert_eq!(code, 1);
    assert!(out.contains("built:    aaaa") && out.contains("deployed: bbbb") && out.contains("MISMATCH"), "{out}");

    let (code, out) = run(&["address", "down"]);
    assert_eq!(code, 2);
    assert!(!out.contains("MATCH"), "{out}");

    // The build left no binary, then there is no place to put one: the check was not made, so this is not a mismatch.
    assert_eq!(run_with(&["address", "same"], &[("NO_BINARY", "1")]).0, 2);
    fs::remove_dir_all(repo.join("target")).unwrap();
    fs::write(repo.join("target"), "").unwrap();
    assert_eq!(run(&["address", "same"]).0, 2);
}
