pub mod audio;
pub mod cleanup;
pub mod state;
pub mod stt;

pub use audio::{PreRollBuffer, VadGuard, PRE_ROLL_MS, PRE_ROLL_SAMPLES, TARGET_SAMPLE_RATE};
pub use cleanup::{
    pass_a_deterministic, pass_a_with_style, pass_b_llm_polish, CleanupConfig, CleanupStyle, PassBResult,
};
pub use state::{DictationEvent, DictationMode, DictationState, DictationStateMachine, TransitionError};
pub use stt::{MockSttEngine, SttEngine, SttError, SttResult};
