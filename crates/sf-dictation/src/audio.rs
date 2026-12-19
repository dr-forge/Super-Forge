pub const TARGET_SAMPLE_RATE: usize = 16_000;
pub const PRE_ROLL_MS: usize = 300;
pub const PRE_ROLL_SAMPLES: usize = (TARGET_SAMPLE_RATE * PRE_ROLL_MS) / 1000;

/// Fixed-capacity ring buffer preserving the last 300 ms of 16 kHz mono f32 audio.
#[derive(Debug, Clone)]
pub struct PreRollBuffer {
    buf: Vec<f32>,
    capacity: usize,
    write_pos: usize,
    filled: usize,
}

impl Default for PreRollBuffer {
    fn default() -> Self {
        Self::new(PRE_ROLL_SAMPLES)
    }
}

impl PreRollBuffer {
    pub fn new(capacity: usize) -> Self {
        Self {
            buf: vec![0.0; capacity.max(1)],
            capacity: capacity.max(1),
            write_pos: 0,
            filled: 0,
        }
    }

    pub fn capacity(&self) -> usize {
        self.capacity
    }

    pub fn len(&self) -> usize {
        self.filled
    }

    pub fn is_empty(&self) -> bool {
        self.filled == 0
    }

    pub fn push_slice(&mut self, samples: &[f32]) {
        for &s in samples {
            self.buf[self.write_pos] = s;
            self.write_pos = (self.write_pos + 1) % self.capacity;
            if self.filled < self.capacity {
                self.filled += 1;
            }
        }
    }

    pub fn drain_ordered(&mut self) -> Vec<f32> {
        let mut out = Vec::with_capacity(self.filled);
        if self.filled == self.capacity {
            out.extend_from_slice(&self.buf[self.write_pos..]);
            out.extend_from_slice(&self.buf[..self.write_pos]);
        } else {
            out.extend_from_slice(&self.buf[..self.filled]);
        }
        self.write_pos = 0;
        self.filled = 0;
        out
    }
}

/// Energy + active-frame VAD guard to prevent STT hallucinations on silence or low noise.
#[derive(Debug, Clone)]
pub struct VadGuard {
    pub rms_threshold: f32,
    pub min_active_frames: usize,
    pub frame_size: usize,
}

impl Default for VadGuard {
    fn default() -> Self {
        Self {
            rms_threshold: 0.015,
            min_active_frames: 3,
            frame_size: 320,
        }
    }
}

impl VadGuard {
    pub fn rms(samples: &[f32]) -> f32 {
        if samples.is_empty() {
            return 0.0;
        }
        let sum_sq: f32 = samples.iter().map(|s| s * s).sum();
        (sum_sq / samples.len() as f32).sqrt()
    }

    pub fn has_speech(&self, samples: &[f32]) -> bool {
        // `chunks_exact(0)` panics, and empty audio can never be speech.
        if self.frame_size == 0 || samples.is_empty() {
            return false;
        }
        if samples.len() < self.frame_size {
            // A sub-frame buffer can contribute at most one active frame, so it must
            // not bypass `min_active_frames` (e.g. tiny clicks/pops with the default 3).
            if self.min_active_frames > 1 {
                return false;
            }
            return Self::rms(samples) >= self.rms_threshold;
        }
        let mut active_frames = samples
            .chunks_exact(self.frame_size)
            .filter(|frame| Self::rms(frame) >= self.rms_threshold)
            .count();
        // Count a non-empty trailing remainder as a frame only when it is at least
        // half a frame long, so a few leftover samples cannot inflate the count.
        let remainder = &samples[samples.len() - samples.len() % self.frame_size..];
        if remainder.len() >= self.frame_size.div_ceil(2) && Self::rms(remainder) >= self.rms_threshold
        {
            active_frames += 1;
        }
        active_frames >= self.min_active_frames
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pre_roll_buffer_wraps_and_drains_in_chronological_order() {
        let mut ring = PreRollBuffer::new(4);
        ring.push_slice(&[1.0, 2.0, 3.0, 4.0, 5.0, 6.0]);
        assert_eq!(ring.len(), 4);
        assert_eq!(ring.drain_ordered(), vec![3.0, 4.0, 5.0, 6.0]);
        assert!(ring.is_empty());
    }

    #[test]
    fn default_pre_roll_holds_exact_300ms_at_16khz() {
        let ring = PreRollBuffer::default();
        assert_eq!(ring.capacity(), 4800);
    }

    #[test]
    fn vad_guard_rejects_silence_and_accepts_speech_energy() {
        let guard = VadGuard::default();
        let silence = vec![0.001_f32; 3200];
        assert!(!guard.has_speech(&silence));

        let speech: Vec<f32> = (0..1600)
            .map(|i| 0.2 * (2.0 * std::f32::consts::PI * 440.0 * (i as f32 / 16_000.0)).sin())
            .collect();
        assert!(guard.has_speech(&speech));
    }
    fn tone(samples: usize, amp: f32) -> Vec<f32> {
        (0..samples)
            .map(|i| amp * (2.0 * std::f32::consts::PI * 440.0 * (i as f32 / 16_000.0)).sin())
            .collect()
    }

    #[test]
    fn vad_guard_zero_frame_size_does_not_panic_and_returns_false() {
        let guard = VadGuard {
            frame_size: 0,
            ..VadGuard::default()
        };
        assert!(!guard.has_speech(&tone(1600, 0.5)));
        assert!(!guard.has_speech(&[]));
    }

    #[test]
    fn vad_guard_empty_audio_returns_false_even_with_zero_threshold() {
        let guard = VadGuard {
            rms_threshold: 0.0,
            min_active_frames: 0,
            ..VadGuard::default()
        };
        assert!(!guard.has_speech(&[]));
    }

    #[test]
    fn vad_guard_short_loud_click_does_not_bypass_default_min_active_frames() {
        let guard = VadGuard::default();
        assert_eq!(guard.min_active_frames, 3);
        let click = vec![0.9_f32; 40];
        assert!(click.len() < guard.frame_size);
        assert!(!guard.has_speech(&click));
        // Two full loud frames plus a loud remainder still fall short of 3 frames.
        let mut two_frames = tone(640, 0.4);
        two_frames.extend(vec![0.9_f32; 10]);
        assert!(!guard.has_speech(&two_frames));
    }

    #[test]
    fn vad_guard_short_buffer_allowed_only_when_one_active_frame_suffices() {
        let click = vec![0.9_f32; 40];
        let one = VadGuard {
            min_active_frames: 1,
            ..VadGuard::default()
        };
        assert!(one.has_speech(&click));
        let zero = VadGuard {
            min_active_frames: 0,
            ..VadGuard::default()
        };
        assert!(zero.has_speech(&click));
        let quiet = vec![0.0001_f32; 40];
        assert!(!one.has_speech(&quiet));
    }

    #[test]
    fn vad_guard_valid_multi_frame_speech_still_passes() {
        let guard = VadGuard::default();
        assert!(guard.has_speech(&tone(1600, 0.2)));
        assert!(guard.has_speech(&tone(3 * 320 + 200, 0.2)));
    }
}
