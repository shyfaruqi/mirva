fn main() {
  if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
    println!("cargo:rerun-if-changed=src/folder_dialog.cpp");
    cc::Build::new().cpp(true).file("src/folder_dialog.cpp").compile("mirva_folder_dialog");
    for library in ["ole32","shell32","user32","uuid"] {
      println!("cargo:rustc-link-lib={library}");
    }
  }
  tauri_build::build()
}
