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
        if samples.len() < self.frame_size {
            return Self::rms(samples) >= self.rms_threshold;
        }
        let active_frames = samples
            .chunks_exact(self.frame_size)
            .filter(|frame| Self::rms(frame) >= self.rms_threshold)
            .count();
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
}
