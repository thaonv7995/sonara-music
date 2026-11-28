#!/usr/bin/env python3
"""
Dynamic EQ and Frequency Masking
Analyzes frequency content and applies intelligent EQ to prevent frequency clashing
"""

import sys
import json
import librosa
import soundfile as sf
import numpy as np
from scipy.signal import butter, sosfilt

def butter_bandpass(lowcut, highcut, sr, order=5):
    """Create butterworth bandpass filter"""
    nyq = 0.5 * sr
    low = lowcut / nyq
    high = highcut / nyq
    sos = butter(order, [low, high], btype='band', output='sos')
    return sos

def analyze_frequency_content(y, sr):
    """
    Analyze frequency distribution in track
    Returns energy in different frequency bands
    """
    # Define frequency bands (in Hz)
    bands = {
        'sub_bass': (20, 60),
        'bass': (60, 250),
        'low_mid': (250, 500),
        'mid': (500, 2000),
        'high_mid': (2000, 4000),
        'presence': (4000, 6000),
        'brilliance': (6000, 20000)
    }

    energy_profile = {}

    for band_name, (low, high) in bands.items():
        # Apply bandpass filter
        sos = butter_bandpass(low, high, sr)
        filtered = sosfilt(sos, y)

        # Calculate RMS energy
        rms_energy = np.sqrt(np.mean(filtered ** 2))
        energy_profile[band_name] = float(rms_energy)

    return energy_profile

def calculate_eq_adjustments(track1_profile, track2_profile):
    """
    Calculate EQ adjustments to reduce frequency masking
    When both tracks have energy in same band, reduce one slightly
    """
    adjustments = {
        'track1': {},
        'track2': {}
    }

    # Normalize profiles
    max_energy = max(
        max(track1_profile.values()),
        max(track2_profile.values())
    )

    for band in track1_profile.keys():
        e1 = track1_profile[band] / max_energy
        e2 = track2_profile[band] / max_energy

        # If both tracks have significant energy in same band
        if e1 > 0.3 and e2 > 0.3:
            # Reduce the one with more energy slightly
            if e1 > e2:
                adjustments['track1'][band] = -2  # -2 dB
                adjustments['track2'][band] = 0
            else:
                adjustments['track1'][band] = 0
                adjustments['track2'][band] = -2  # -2 dB
        else:
            adjustments['track1'][band] = 0
            adjustments['track2'][band] = 0

    return adjustments

def apply_eq_band(y, sr, lowcut, highcut, gain_db):
    """
    Apply EQ to specific frequency band
    """
    if gain_db == 0:
        return y

    # Extract band
    sos = butter_bandpass(lowcut, highcut, sr)
    band_signal = sosfilt(sos, y)

    # Apply gain
    gain_linear = 10 ** (gain_db / 20)
    boosted_band = band_signal * gain_linear

    # Subtract original band and add processed band
    result = y - band_signal + boosted_band

    return result

def apply_dynamic_eq(
    track1_path,
    track2_path,
    output1_path,
    output2_path
):
    """
    Apply dynamic EQ to two tracks to reduce frequency masking

    Args:
        track1_path: Path to first track
        track2_path: Path to second track
        output1_path: Path for EQ'd track 1
        output2_path: Path for EQ'd track 2

    Returns:
        Dict with success status and EQ adjustments applied
    """
    try:
        # Load tracks
        y1, sr1 = librosa.load(track1_path, sr=None)
        y2, sr2 = librosa.load(track2_path, sr=None)

        # Resample if needed
        if sr1 != sr2:
            y2 = librosa.resample(y2, orig_sr=sr2, target_sr=sr1)
            sr = sr1
        else:
            sr = sr1

        # Analyze frequency content
        profile1 = analyze_frequency_content(y1, sr)
        profile2 = analyze_frequency_content(y2, sr)

        # Calculate EQ adjustments
        adjustments = calculate_eq_adjustments(profile1, profile2)

        # Apply EQ to track 1
        y1_eq = y1.copy()
        bands = {
            'sub_bass': (20, 60),
            'bass': (60, 250),
            'low_mid': (250, 500),
            'mid': (500, 2000),
            'high_mid': (2000, 4000),
            'presence': (4000, 6000),
            'brilliance': (6000, 20000)
        }

        for band_name, (low, high) in bands.items():
            gain = adjustments['track1'].get(band_name, 0)
            if gain != 0:
                y1_eq = apply_eq_band(y1_eq, sr, low, high, gain)

        # Apply EQ to track 2
        y2_eq = y2.copy()
        for band_name, (low, high) in bands.items():
            gain = adjustments['track2'].get(band_name, 0)
            if gain != 0:
                y2_eq = apply_eq_band(y2_eq, sr, low, high, gain)

        # Normalize to prevent clipping
        max_amp1 = np.max(np.abs(y1_eq))
        if max_amp1 > 0.99:
            y1_eq = y1_eq * 0.99 / max_amp1

        max_amp2 = np.max(np.abs(y2_eq))
        if max_amp2 > 0.99:
            y2_eq = y2_eq * 0.99 / max_amp2

        # Save outputs
        sf.write(output1_path, y1_eq, sr)
        sf.write(output2_path, y2_eq, sr)

        result = {
            'success': True,
            'track1_profile': profile1,
            'track2_profile': profile2,
            'adjustments': adjustments,
            'sample_rate': int(sr)
        }

        return result

    except Exception as e:
        import traceback
        return {
            'success': False,
            'error': str(e),
            'traceback': traceback.format_exc()
        }

if __name__ == '__main__':
    if len(sys.argv) < 5:
        print(json.dumps({
            'error': 'Usage: dynamic_eq.py <track1_in> <track2_in> <track1_out> <track2_out>'
        }))
        sys.exit(1)

    track1_in = sys.argv[1]
    track2_in = sys.argv[2]
    track1_out = sys.argv[3]
    track2_out = sys.argv[4]

    result = apply_dynamic_eq(track1_in, track2_in, track1_out, track2_out)
    print(json.dumps(result))
