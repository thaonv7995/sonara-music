#!/usr/bin/env python3
"""
Loudness Matching Script
Analyzes loudness of audio segments and applies gain to match levels
Prevents volume jumps between segments in a mix
"""

import sys
import json
import librosa
import soundfile as sf
import numpy as np
import pyloudnorm as pyln


def analyze_loudness(audio_path):
    """
    Analyze integrated loudness (LUFS) of an audio file

    Args:
        audio_path: Path to audio file

    Returns:
        Dict with loudness measurements in LUFS
    """
    try:
        # Load audio
        y, sr = librosa.load(audio_path, sr=None, mono=False)

        # Convert to mono for loudness analysis if stereo
        if y.ndim > 1:
            y_mono = np.mean(y, axis=0)
        else:
            y_mono = y

        # Create loudness meter
        meter = pyln.Meter(sr)

        # Measure integrated loudness (LUFS)
        loudness = meter.integrated_loudness(y_mono)

        return {
            'success': True,
            'loudness': float(loudness),
            'sample_rate': int(sr)
        }

    except Exception as e:
        import traceback
        return {
            'success': False,
            'error': str(e),
            'traceback': traceback.format_exc()
        }


def match_loudness(
    input_path,
    output_path,
    target_loudness=-14.0
):
    """
    Match audio file to target loudness level

    Args:
        input_path: Path to input audio file
        output_path: Path for output audio file
        target_loudness: Target loudness in LUFS (default: -14.0 LUFS)

    Returns:
        Dict with success status and gain applied
    """
    try:
        # Load audio
        y, sr = librosa.load(input_path, sr=None, mono=False)

        # Convert to mono for loudness analysis
        if y.ndim > 1:
            y_mono = np.mean(y, axis=0)
        else:
            y_mono = y

        # Create loudness meter
        meter = pyln.Meter(sr)

        # Measure current loudness
        current_loudness = meter.integrated_loudness(y_mono)

        # Calculate required gain
        gain_db = target_loudness - current_loudness
        gain_linear = 10 ** (gain_db / 20)

        # Apply gain
        y_normalized = y * gain_linear

        # Prevent clipping
        max_amp = np.max(np.abs(y_normalized))
        if max_amp > 0.99:
            y_normalized = y_normalized * 0.99 / max_amp

        # Save output
        sf.write(output_path, y_normalized.T if y.ndim > 1 else y_normalized, sr)

        # Verify final loudness
        if y_normalized.ndim > 1:
            y_normalized_mono = np.mean(y_normalized, axis=0)
        else:
            y_normalized_mono = y_normalized

        final_loudness = meter.integrated_loudness(y_normalized_mono)

        return {
            'success': True,
            'original_loudness': float(current_loudness),
            'target_loudness': float(target_loudness),
            'final_loudness': float(final_loudness),
            'gain_db': float(gain_db),
            'gain_linear': float(gain_linear),
            'sample_rate': int(sr)
        }

    except Exception as e:
        import traceback
        return {
            'success': False,
            'error': str(e),
            'traceback': traceback.format_exc()
        }


def match_loudness_to_reference(
    input_path,
    reference_path,
    output_path
):
    """
    Match input audio to the loudness of a reference audio file

    Args:
        input_path: Path to input audio to be adjusted
        reference_path: Path to reference audio (target loudness)
        output_path: Path for output audio

    Returns:
        Dict with success status and measurements
    """
    try:
        # Analyze reference loudness
        ref_result = analyze_loudness(reference_path)
        if not ref_result['success']:
            return ref_result

        target_loudness = ref_result['loudness']

        # Match input to reference loudness
        result = match_loudness(input_path, output_path, target_loudness)

        if result['success']:
            result['reference_loudness'] = float(target_loudness)

        return result

    except Exception as e:
        import traceback
        return {
            'success': False,
            'error': str(e),
            'traceback': traceback.format_exc()
        }


if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(json.dumps({
            'error': 'Usage: match_loudness.py <command> <args...>',
            'commands': {
                'analyze': 'analyze <audio_file>',
                'match': 'match <input> <output> <target_lufs>',
                'match_reference': 'match_reference <input> <reference> <output>'
            }
        }))
        sys.exit(1)

    command = sys.argv[1]

    if command == 'analyze':
        if len(sys.argv) < 3:
            print(json.dumps({'error': 'Usage: analyze <audio_file>'}))
            sys.exit(1)

        result = analyze_loudness(sys.argv[2])
        print(json.dumps(result))

    elif command == 'match':
        if len(sys.argv) < 5:
            print(json.dumps({'error': 'Usage: match <input> <output> <target_lufs>'}))
            sys.exit(1)

        input_file = sys.argv[2]
        output_file = sys.argv[3]
        target_lufs = float(sys.argv[4])

        result = match_loudness(input_file, output_file, target_lufs)
        print(json.dumps(result))

    elif command == 'match_reference':
        if len(sys.argv) < 5:
            print(json.dumps({'error': 'Usage: match_reference <input> <reference> <output>'}))
            sys.exit(1)

        input_file = sys.argv[2]
        reference_file = sys.argv[3]
        output_file = sys.argv[4]

        result = match_loudness_to_reference(input_file, reference_file, output_file)
        print(json.dumps(result))

    else:
        print(json.dumps({'error': f'Unknown command: {command}'}))
        sys.exit(1)
