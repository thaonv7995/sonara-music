#!/usr/bin/env python3
"""
Song Structure Detection using librosa
Detects intro, verse, chorus, outro sections
"""

import sys
import json
import librosa
import numpy as np
from scipy.signal import find_peaks

def analyze_structure(audio_path):
    """Detect song structure (intro, verse, chorus, outro)"""
    try:
        # Load audio file
        y, sr = librosa.load(audio_path, sr=None)
        duration = librosa.get_duration(y=y, sr=sr)
        
        # Calculate energy profile (RMS energy over time)
        rms = librosa.feature.rms(y=y)[0]
        times = librosa.frames_to_time(np.arange(len(rms)), sr=sr)
        
        # Normalize energy
        energy_normalized = (rms - np.min(rms)) / (np.max(rms) - np.min(rms) + 1e-6)
        
        # Find peaks (likely chorus sections - high energy)
        peaks, properties = find_peaks(energy_normalized, height=0.6, distance=int(len(rms) * 0.1))
        peak_times = times[peaks]
        peak_energies = energy_normalized[peaks]
        
        # Sort peaks by energy (highest first)
        peak_indices = np.argsort(peak_energies)[::-1]
        top_peaks = peak_times[peak_indices[:3]]  # Top 3 energy peaks
        
        # Identify sections
        intro_end = min(30.0, duration * 0.15)
        outro_start = max(duration - 30.0, duration * 0.85)
        
        # Chorus candidates (high energy peaks, not in intro/outro)
        chorus_segments = []
        for peak_time in top_peaks:
            if intro_end < peak_time < outro_start:
                # Estimate chorus duration (typically 15-30 seconds)
                chorus_start = max(0, peak_time - 10)
                chorus_end = min(duration, peak_time + 20)
                chorus_segments.append({
                    'start': float(chorus_start),
                    'end': float(chorus_end),
                    'energy': float(energy_normalized[np.argmin(np.abs(times - peak_time))]),
                    'type': 'chorus'
                })
        
        # If no chorus found, use middle section
        if not chorus_segments:
            middle_start = duration * 0.25
            middle_end = duration * 0.75
            chorus_segments.append({
                'start': float(middle_start),
                'end': float(middle_end),
                'energy': 0.7,
                'type': 'middle'
            })
        
        result = {
            'duration': float(duration),
            'intro': {'start': 0.0, 'end': float(intro_end)},
            'outro': {'start': float(outro_start), 'end': float(duration)},
            'chorus_segments': chorus_segments,
            'energy_profile': {
                'times': times.tolist(),
                'energy': energy_normalized.tolist()
            }
        }
        
        return result
        
    except Exception as e:
        return {
            'error': str(e),
            'duration': None,
            'intro': None,
            'outro': None,
            'chorus_segments': []
        }

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(json.dumps({'error': 'Audio file path required'}))
        sys.exit(1)
    
    audio_path = sys.argv[1]
    result = analyze_structure(audio_path)
    print(json.dumps(result))

