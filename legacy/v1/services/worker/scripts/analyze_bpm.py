#!/usr/bin/env python3
"""
BPM Detection using librosa
Analyzes audio file to detect BPM, beat positions, and tempo stability
"""

import sys
import json
import librosa
import numpy as np

def analyze_bpm(audio_path):
    """Analyze BPM and beat positions from audio file"""
    try:
        # Load audio file
        y, sr = librosa.load(audio_path, sr=None)
        
        # Estimate tempo and beat frames
        tempo, beats = librosa.beat.beat_track(y=y, sr=sr, units='time')
        
        # Calculate tempo stability (variance of inter-beat intervals)
        if len(beats) > 1:
            intervals = np.diff(beats)
            tempo_stability = 1.0 / (1.0 + np.std(intervals))  # Higher is more stable
        else:
            tempo_stability = 0.5
        
        # Convert beats to array
        beats_array = beats.tolist()
        
        result = {
            'bpm': float(tempo),
            'confidence': float(min(1.0, tempo_stability)),
            'beat_positions': beats_array,
            'sample_rate': int(sr),
            'duration': float(librosa.get_duration(y=y, sr=sr))
        }
        
        return result
        
    except Exception as e:
        return {
            'error': str(e),
            'bpm': None,
            'confidence': 0.0,
            'beat_positions': []
        }

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(json.dumps({'error': 'Audio file path required'}))
        sys.exit(1)
    
    audio_path = sys.argv[1]
    result = analyze_bpm(audio_path)
    print(json.dumps(result))

