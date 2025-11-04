#!/usr/bin/env python3
"""
Beat-Synchronized Crossfade with Equal-Power Curve
Creates seamless transitions between tracks by aligning beats
"""

import sys
import json
import librosa
import soundfile as sf
import numpy as np
from scipy.interpolate import interp1d

def equal_power_fade(length, fade_type='in'):
    """
    Generate equal-power fade curve (sounds more natural than linear)
    Uses quarter-sine curve to maintain constant power
    """
    t = np.linspace(0, np.pi / 2, length)
    if fade_type == 'in':
        return np.sin(t)  # Fade in: 0 -> 1
    else:
        return np.cos(t)  # Fade out: 1 -> 0

def find_nearest_beat(time, beat_times):
    """Find the nearest beat to a given time"""
    idx = np.argmin(np.abs(beat_times - time))
    return beat_times[idx], idx

def beat_sync_crossfade(
    track1_path,
    track2_path,
    output_path,
    fade_duration=4.0,
    crossfade_position=None,
    intro_fade_track1=False,
    outro_fade_track2=False,
    intro_fade_duration=2.0,
    outro_fade_duration=3.0
):
    """
    Create beat-synchronized crossfade between two tracks

    Args:
        track1_path: Path to first track (will fade out)
        track2_path: Path to second track (will fade in)
        output_path: Path for output file
        fade_duration: Crossfade duration in seconds
        crossfade_position: Where to start crossfade in track1 (auto if None)

    Returns:
        Dict with success status and metadata
    """
    try:
        # Load audio files
        y1, sr1 = librosa.load(track1_path, sr=None)
        y2, sr2 = librosa.load(track2_path, sr=None)

        # Ensure same sample rate
        if sr1 != sr2:
            y2 = librosa.resample(y2, orig_sr=sr2, target_sr=sr1)
            sr = sr1
        else:
            sr = sr1

        # Detect beats for both tracks
        tempo1, beat_frames1 = librosa.beat.beat_track(y=y1, sr=sr)
        tempo2, beat_frames2 = librosa.beat.beat_track(y=y2, sr=sr)

        beat_times1 = librosa.frames_to_time(beat_frames1, sr=sr)
        beat_times2 = librosa.frames_to_time(beat_frames2, sr=sr)

        # Calculate crossfade parameters
        fade_samples = int(fade_duration * sr)

        # Find crossfade point (align to beat)
        if crossfade_position is None:
            # Default: start crossfade 4 bars before end of track1
            bars_before_end = 4
            beats_per_bar = 4  # Assume 4/4 time
            beats_before_end = bars_before_end * beats_per_bar

            if len(beat_times1) > beats_before_end:
                crossfade_start = beat_times1[-beats_before_end]
            else:
                # Fallback: last quarter of track
                crossfade_start = len(y1) / sr * 0.75
        else:
            crossfade_start = crossfade_position

        # Snap to nearest beat in track1
        crossfade_start_beat, _ = find_nearest_beat(crossfade_start, beat_times1)
        crossfade_start_sample = int(crossfade_start_beat * sr)

        # Find matching beat phase in track2 for beat-sync
        # Use first strong beat in track2
        crossfade_track2_start = beat_times2[0] if len(beat_times2) > 0 else 0
        crossfade_track2_start_sample = int(crossfade_track2_start * sr)

        # Generate equal-power crossfade curves
        fade_out_curve = equal_power_fade(fade_samples, 'out')
        fade_in_curve = equal_power_fade(fade_samples, 'in')

        # Calculate output length
        track1_end = crossfade_start_sample + fade_samples
        output_length = track1_end + (len(y2) - crossfade_track2_start_sample)

        # Create output buffer
        y_out = np.zeros(output_length)

        # Part 1: Track1 before crossfade (full volume)
        y_out[:crossfade_start_sample] = y1[:crossfade_start_sample]

        # Part 2: Crossfade region (mix both tracks)
        track1_fade_end = min(crossfade_start_sample + fade_samples, len(y1))
        track2_fade_end = min(crossfade_track2_start_sample + fade_samples, len(y2))

        # Ensure we have enough samples
        actual_fade_length = min(
            fade_samples,
            track1_fade_end - crossfade_start_sample,
            track2_fade_end - crossfade_track2_start_sample
        )

        # Apply crossfade
        track1_segment = y1[crossfade_start_sample:crossfade_start_sample + actual_fade_length]
        track2_segment = y2[crossfade_track2_start_sample:crossfade_track2_start_sample + actual_fade_length]

        # Adjust curves if fade was shortened
        if actual_fade_length < fade_samples:
            fade_out_curve = equal_power_fade(actual_fade_length, 'out')
            fade_in_curve = equal_power_fade(actual_fade_length, 'in')

        # Mix with equal-power curves
        crossfade_mix = track1_segment * fade_out_curve[:len(track1_segment)] + \
                       track2_segment * fade_in_curve[:len(track2_segment)]

        y_out[crossfade_start_sample:crossfade_start_sample + actual_fade_length] = crossfade_mix

        # Part 3: Track2 after crossfade (full volume)
        track2_after_fade = crossfade_track2_start_sample + actual_fade_length
        output_after_fade = crossfade_start_sample + actual_fade_length

        remaining_track2 = y2[track2_after_fade:]
        remaining_length = min(len(remaining_track2), output_length - output_after_fade)

        y_out[output_after_fade:output_after_fade + remaining_length] = remaining_track2[:remaining_length]

        # Apply intro fade to track1 portion if requested (first track in mix)
        if intro_fade_track1:
            intro_samples = int(intro_fade_duration * sr)
            intro_end = min(intro_samples, crossfade_start_sample)  # Only fade the track1 portion
            if intro_end > 0:
                intro_curve = equal_power_fade(intro_end, 'in')
                y_out[:intro_end] = y_out[:intro_end] * intro_curve

        # Apply outro fade to track2 portion if requested (last track in mix)
        if outro_fade_track2:
            # Outro fade should only affect the track2 portion (after crossfade)
            track2_start_in_output = output_after_fade
            track2_length_in_output = len(y_out) - track2_start_in_output
            outro_samples = int(outro_fade_duration * sr)
            outro_samples = min(outro_samples, track2_length_in_output)

            if outro_samples > 0:
                outro_curve = equal_power_fade(outro_samples, 'out')
                y_out[-outro_samples:] = y_out[-outro_samples:] * outro_curve

        # Normalize to prevent clipping
        max_amplitude = np.max(np.abs(y_out))
        if max_amplitude > 0.99:
            y_out = y_out * 0.99 / max_amplitude

        # Save output
        sf.write(output_path, y_out, sr)

        # Calculate output duration
        output_duration = len(y_out) / sr

        result = {
            'success': True,
            'output_duration': float(output_duration),
            'crossfade_start': float(crossfade_start_beat),
            'crossfade_duration': float(actual_fade_length / sr),
            'track1_bpm': float(tempo1),
            'track2_bpm': float(tempo2),
            'beat_aligned': True,
            'fade_type': 'equal_power'
        }

        return result

    except Exception as e:
        return {
            'success': False,
            'error': str(e)
        }

if __name__ == '__main__':
    if len(sys.argv) < 4:
        print(json.dumps({
            'error': 'Usage: beat_sync_crossfade.py <track1> <track2> <output> [fade_dur] [pos] [intro_t1] [outro_t2]'
        }))
        sys.exit(1)

    track1_path = sys.argv[1]
    track2_path = sys.argv[2]
    output_path = sys.argv[3]
    fade_duration = float(sys.argv[4]) if len(sys.argv) > 4 else 4.0
    crossfade_pos = float(sys.argv[5]) if len(sys.argv) > 5 else None
    intro_fade_track1 = sys.argv[6].lower() == 'true' if len(sys.argv) > 6 else False
    outro_fade_track2 = sys.argv[7].lower() == 'true' if len(sys.argv) > 7 else False

    result = beat_sync_crossfade(
        track1_path,
        track2_path,
        output_path,
        fade_duration,
        crossfade_pos,
        intro_fade_track1,
        outro_fade_track2
    )

    print(json.dumps(result))
