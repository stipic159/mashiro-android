mod ai;
mod auth;
mod catalog;
mod library;
pub mod media;
mod playback;
mod radio;
mod share;
pub use share::*;

pub use ai::*;
pub use auth::*;
pub use catalog::*;
pub use library::*;
pub use media::*;
pub use playback::*;
pub use radio::*;

pub(crate) const DEFAULT_STATION: &str = "user:onyourwave";

#[derive(serde::Serialize)]
pub struct Ok_ {
    pub ok: bool,
}
