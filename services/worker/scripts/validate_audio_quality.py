#!/usr/bin/env python3
"""
Audio Quality Validation
Checks audio file for quality issues before processing
"""

import sys
import json
import librosa
import numpy as np
import soundfile as sf

def validate_audio_quality(audio_path):
    """
    Validate audio quality and detect issues

    Checks:
    - Sample rate (should be >= 44.1kHz)
    - Bit depth
    - Clipping detection
    - Silence detection
    - Corruption check
    - Stereo/mono verification

    Args:
        audio_path: Path to audio file

    Returns:
        Dict with validation results
    """
    try:
        errors = []
        warnings = []
        info = {}

        # Load audio file info
        file_info = sf.info(audio_path)
        info['sample_rate'] = file_info.samplerate
        info['channels'] = file_info.channels
        info['duration'] = file_info.duration
        info['format'] = file_info.format
        info['subtype'] = file_info.subtype

        # Load audio data
        y, sr = librosa.load(audio_path, sr=None, mono=False)

        # Handle mono vs stereo
        if len(y.shape) == 1:
            # Mono
            y_mono = y
            info['is_stereo'] = False
        else:
            # Stereo
            y_mono = librosa.to_mono(y)
            info['is_stereo'] = True

        # 1. Check sample rate
        if sr < 44100:
            warnings.append(f'Low sample rate: {sr}Hz (recommended: >= 44100Hz)')
        elif sr > 192000:
            warnings.append(f'Very high sample rate: {sr}Hz (may be unnecessary)')
        else:
            info['sample_rate_ok'] = True

        # 2. Check duration
        duration = librosa.get_duration(y=y_mono, sr=sr)
        if duration < 10:
            warnings.append(f'Very short duration: {duration:.1f}s')
        elif duration > 3600:
            warnings.append(f'Very long duration: {duration:.1f}s')

        info['duration_seconds'] = float(duration)

        # 3. Detect clipping
        # Clipping occurs when amplitude reaches maximum (1.0 or -1.0)
        clipping_threshold = 0.99
        clipped_samples = np.sum(np.abs(y_mono) >= clipping_threshold)
        clipping_ratio = clipped_samples / len(y_mono)

        info['clipping_ratio'] = float(clipping_ratio)
        info['clipped_samples'] = int(clipped_samples)

        if clipping_ratio > 0.01:  # More than 1% clipped
            errors.append(f'Severe clipping detected: {clipping_ratio*100:.2f}% of samples')
        elif clipping_ratio > 0.001:  # More than 0.1% clipped
            warnings.append(f'Clipping detected: {clipping_ratio*100:.2f}% of samples')

        # 4. Detect silence
        # Check if audio is mostly silent
        rms = librosa.feature.rms(y=y_mono)[0]
        avg_rms = np.mean(rms)

        info['average_rms'] = float(avg_rms)

        if avg_rms < 0.001:
            errors.append(f'Audio is mostly silent (RMS: {avg_rms:.6f})')
        elif avg_rms < 0.01:
            warnings.append(f'Audio is very quiet (RMS: {avg_rms:.6f})')

        # 5. Check for DC offset
        dc_offset = np.mean(y_mono)
        info['dc_offset'] = float(dc_offset)

        if abs(dc_offset) > 0.01:
            warnings.append(f'DC offset detected: {dc_offset:.4f}')

        # 6. Check dynamic range
        peak = np.max(np.abs(y_mono))
        if peak > 0:
            # Calculate crest factor (peak to RMS ratio)
            crest_factor = peak / (avg_rms + 1e-10)
            info['crest_factor'] = float(crest_factor)
            info['peak_amplitude'] = float(peak)

            # Low crest factor indicates heavy compression/limiting
            if crest_factor < 2.0:
                warnings.append(f'Very low dynamic range (crest factor: {crest_factor:.2f})')
        else:
            errors.append('Audio has no signal (peak amplitude is zero)')

        # 7. Check for corruption (NaN or Inf values)
        if np.any(np.isnan(y_mono)) or np.any(np.isinf(y_mono)):
            errors.append('Audio file contains invalid values (NaN or Inf)')

        # 8. Frequency analysis
        # Check if audio has reasonable frequency content
        D = librosa.stft(y_mono)
        magnitude = np.abs(D)
        freq_energy = np.sum(magnitude, axis=1)

        # Check if most energy is in reasonable frequency range
        # Human hearing: 20Hz - 20kHz
        freqs = librosa.fft_frequencies(sr=sr)
        audible_range = (freqs >= 20) & (freqs <= 20000)
        audible_energy = np.sum(freq_energy[audible_range])
        total_energy = np.sum(freq_energy)

        if total_energy > 0:
            audible_ratio = audible_energy / total_energy
            info['audible_energy_ratio'] = float(audible_ratio)

            if audible_ratio < 0.5:
                warnings.append(f'Low audible frequency content: {audible_ratio*100:.1f}%')

        # 9. Overall quality score (0-100)
        quality_score = 100.0

        # Deduct for errors
        quality_score -= len(errors) * 30

        # Deduct for warnings
        quality_score -= len(warnings) * 10

        # Deduct for clipping
        quality_score -= clipping_ratio * 50

        # Deduct for low RMS
        if avg_rms < 0.01:
            quality_score -= 20

        quality_score = max(0.0, min(100.0, quality_score))
        info['quality_score'] = float(quality_score)

        # Determine pass/fail
        passed = len(errors) == 0 and quality_score >= 50

        result = {
            'passed': passed,
            'errors': errors,
            'warnings': warnings,
            'info': info,
            'quality_score': quality_score
        }

        return result

    except Exception as e:
        import traceback
        return {
            'passed': False,
            'errors': [f'Validation failed: {str(e)}'],
            'warnings': [],
            'info': {},
            'traceback': traceback.format_exc()
        }

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(json.dumps({
            'passed': False,
            'errors': ['Usage: validate_audio_quality.py <audio_file>']
        }))
        sys.exit(1)

    audio_path = sys.argv[1]
    result = validate_audio_quality(audio_path)
    print(json.dumps(result))
